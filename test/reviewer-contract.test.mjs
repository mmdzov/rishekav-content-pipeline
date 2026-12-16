import test from "node:test";
import assert from "node:assert/strict";
import {evaluateReviewerDecision,validateReviewerResponse,isReviewerApproval,REVIEWER_CONTRACT_VERSION} from "../src/reviewer-contract.mjs";
import {PRIMARY_REVIEWER_MODEL_ID} from "../src/inference-policy.mjs";

const context={claimIds:["C1","C2"],slideCount:7};
const pass={decision:"PASS",summary:"ادعاها با شواهد ارائه‌شده سازگارند و محدودیت‌ها رعایت شده‌اند.",issues:[]};
const issue={severity:"major",description:"این ادعا فراتر از شواهد منبع تعمیم داده شده است.",claim_ids:["C1"],slide_numbers:[3]};

test("accepts a structurally valid clean PASS from the primary reviewer",()=>{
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
test("never turns REJECT into PASS even when all issues are minor",()=>{
 const result=evaluateReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,{decision:"REJECT",summary:pass.summary,issues:[{...issue,severity:"minor"}]},context);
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
test("rejects malformed issue and missing impact locations",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:undefined}]},context),/claim_ids and slide_numbers/);
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:[],slide_numbers:[]}]},context),/affected claim or slide/);
});
test("rejects hallucinated claim IDs and out-of-range slide references",()=>{
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,claim_ids:["C999"]}]},context),/unknown claim ID/);
 assert.throws(()=>validateReviewerResponse({...pass,issues:[{...issue,slide_numbers:[8]}]},context),/invalid slide number/);
});
test("deduplicates issue references and preserves actionable details",()=>{
 const result=validateReviewerResponse({...pass,issues:[{...issue,claim_ids:["C1","C1"],slide_numbers:[3,3]}]},context);
 assert.deepEqual(result.issues[0].claim_ids,["C1"]);assert.deepEqual(result.issues[0].slide_numbers,[3]);
});
test("contract version is explicit for audit records",()=>assert.equal(REVIEWER_CONTRACT_VERSION,"2.0.0"));
