import test from "node:test"; import assert from "node:assert/strict";
import {validate,parseJson,validFreeModel} from "../src/content-guards.mjs";
import {PRIMARY_REVIEWER_MODEL_ID,enforcePrimaryReviewerDecision} from "../src/inference-policy.mjs";
const p={title:"عنوان آزمایشی معتبر",caption:"این یک کپشن آموزشی آزمایشی با دعوت به تعامل است.",category:"فلسفه و تفکر نقادانه",goal:"تحلیل",slides:[{type:"cover",title:"کاور",body:"متن کاور"},...Array.from({length:5},(_,i)=>({type:"content",title:"اسلاید "+i,body:"متن آزمایشی اسلاید"}))],research:{claims:[{id:"C1",claim:"ادعای نخست"},{id:"C2",claim:"ادعای دوم"}],sources:[{title:"A",url:"https://a.example",claims_supported:["C1"]},{title:"B",url:"https://b.example",claims_supported:["C2"]},{title:"C",url:"https://c.example",claims_supported:["C1"]}],confidence:"medium",research_summary:"خلاصه پژوهش",counterpoints:[],limitations:[]}};
test("validates carousel",()=>assert.equal(validate(p).slides.length,6));
test("blocks unverified model",()=>assert.equal(validFreeModel("paid-model",new Set(["x:free"])),false));
test("rejects unsupported visual",()=>{const x=structuredClone(p);x.slides[1].visual={type:"chart"};assert.throws(()=>validate(x),/Unsupported visual/);});
test("parses fenced JSON",()=>assert.deepEqual(parseJson('```json\n{"ok":true}\n```'),{ok:true}));

test("only the explicit primary reviewer can approve",()=>{
 const review={decision:"PASS",issues:[],summary:"Looks supported."};
 assert.equal(enforcePrimaryReviewerDecision(PRIMARY_REVIEWER_MODEL_ID,review).decision,"PASS");
});
test("screening-only PASS is demoted to REJECT",()=>{
 const review={decision:"PASS",issues:[],summary:"Looks supported."};
 const result=enforcePrimaryReviewerDecision("nvidia/nemotron-3.5-lightning:free",review);
 assert.equal(result.decision,"REJECT");
 assert.equal(result.issues.at(-1).severity,"major");
});
test("screening-only REJECT remains a rejection",()=>{
 const review={decision:"REJECT",issues:[{severity:"major",description:"Unsupported claim."}],summary:"Not supported."};
 assert.equal(enforcePrimaryReviewerDecision("nvidia/nemotron-3.5-lightning:free",review),review);
});
test("explicit primary reviewer is not derived from allowlist ordering",()=>{
 assert.equal(PRIMARY_REVIEWER_MODEL_ID,"google/gemma-4-26b-a4b-it:free");
});
