import test from "node:test";
import assert from "node:assert/strict";
import {evaluateReviewerDecision,validateReviewerResponse,isReviewerApproval,REVIEWER_CONTRACT_VERSION} from "../src/reviewer-contract.mjs";
import {PRIMARY_REVIEWER_MODEL_ID} from "../src/inference-policy.mjs";

const sources=[{title:"Source C1",claims_supported:["C1"]},{title:"Source C2",claims_supported:["C2"]}];
const context={claimIds:["C1","C2"],slideCount:7,sources};
const assessment=(claim_id,overrides={})=>({claim_id,verdict:"supported",rationale:"The mapped evidence directly supports the bounded wording of this claim.",source_titles:["Source "+claim_id],slide_numbers:[claim_id==="C1"?2:4],...overrides});
const assessments=[assessment("C1"),assessment("C2")];
const pass={decision:"PASS",summary:"ادعاها با شواهد ارائه‌شده سازگارند و محدودیت‌ها رعایت شده‌اند.",claim_assessments:assessments,issues:[]};
const issue={severity:"major",description:"این ادعا فراتر از شواهد منبع تعمیم داده شده است.",claim_ids:["C1"],slide_numbers:[3]};

test("accepts a clean PASS only when every claim has a mapped assessment",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,pass,context);
 assert.equal(result.decision,"PASS");assert.equal(isReviewerApproval(result),true);
});
test("normalizes contradictory PASS with a major issue to REJECT",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{...pass,issues:[issue]},context);
 assert.equal(result.decision,"REJECT");assert.equal(isReviewerApproval(result),false);
});
test("normalizes contradictory PASS with a critical issue to REJECT",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{...pass,issues:[{...issue,severity:"critical"}]},context);
 assert.equal(result.decision,"REJECT");
});
test("unsupported claim deterministically blocks PASS and creates an actionable issue",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{...pass,claim_assessments:[assessment("C1",{verdict:"not_supported",rationale:"The mapped excerpt does not contain evidence for the causal claim."}),assessment("C2")]},context);
 assert.equal(result.decision,"REJECT");assert.ok(result.issues.some(x=>x.claim_ids.includes("C1")&&x.severity==="major"));
});
test("never turns REJECT into PASS even when all issues are minor",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{...pass,decision:"REJECT",issues:[{...issue,severity:"minor"}]},context);
 assert.equal(result.decision,"REJECT");
});
test("minor issues do not automatically block a valid PASS",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{...pass,issues:[{...issue,severity:"minor"}]},context);
 assert.equal(result.decision,"PASS");assert.equal(isReviewerApproval(result),true);
});
test("fallback reviewer cannot authorize PASS",()=>{
 const result=evaluateReviewerDecision("nvidia/nemotron-3.5-lightning:free",pass,context);
 assert.equal(result.decision,"REJECT");assert.equal(isReviewerApproval(result),false);
});
test("rejects malformed response, missing summary, and unknown decision",()=>{
 assert.throws(()=>validateReviewerResponse(null,context),/object/);
 assert.throws(()=>validateReviewerResponse({...pass,summary:"short"},context),/summary/);
 assert.throws(()=>validateReviewerResponse({...pass,decision:"APPROVE"},context),/PASS or REJECT/);
});
test("rejects missing or duplicate claim assessments",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,claim_assessments:[assessment("C1")]},context),/every research claim/);
 assert.throws(()=>validateReviewerResponse({...pass,claim_assessments:[assessment("C1"),assessment("C1")]},context),/unknown or duplicate/);
});
test("rejects unknown claim IDs and unmapped source titles",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,claim_assessments:[assessment("C999"),assessment("C2")]},context),/unknown or duplicate/);
 assert.throws(()=>validateReviewerResponse({...pass,claim_assessments:[assessment("C1",{source_titles:["Unknown"]}),assessment("C2")]},context),/unknown or unmapped source/);
 assert.throws(()=>validateReviewerResponse({...pass,claim_assessments:[assessment("C1",{source_titles:["Source C2"]}),assessment("C2")]},context),/unknown or unmapped source/);
});
test("rejects malformed issue and missing impact locations",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:undefined}]},context),/claim_ids and slide_numbers/);
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:[],slide_numbers:[]}]},context),/affected claim or slide/);
});
test("rejects hallucinated issue IDs and out-of-range slide references",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:["C999"]}]},context),/unknown claim ID/);
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,slide_numbers:[8]}]},context),/invalid slide number/);
});
test("deduplicates assessment and issue references",()=>{
 const result=validateReviewerResponse({...pass,claim_assessments:[assessment("C1",{source_titles:["Source C1","Source C1"]}),assessment("C2")],issues:[{...issue,claim_ids:["C1","C1"],slide_numbers:[3,3]}]},context);
 assert.deepEqual(result.claim_assessments[0].source_titles,["Source C1"]);
 assert.deepEqual(result.issues[0].claim_ids,["C1"]);assert.deepEqual(result.issues[0].slide_numbers,[3]);
});
test("accepts reviewer references across the full 6–12 slide carousel range",()=>{
 const twelveSlideContext={...context,slideCount:12};
 const twelveSlidePass={...pass,claim_assessments:[assessment("C1",{slide_numbers:[12]}),assessment("C2",{slide_numbers:[11]})]};
 assert.equal(evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,twelveSlidePass,twelveSlideContext).decision,"PASS");
 assert.throws(()=>validateReviewerResponse(pass,{...context,slideCount:13}),/invalid slide count/);
});

test("contract version is explicit for audit records",()=>assert.equal(REVIEWER_CONTRACT_VERSION,"2.2.0"));
