import test from "node:test";
import assert from "node:assert/strict";
import {runGemmaReviewerBenchmark,validateGoldBenchmarkDataset,buildReviewerBatchMessages,GEMMA_BENCHMARK_MAX_TOKENS} from "../src/run-reviewer-benchmark.mjs";
import {PRIMARY_REVIEWER_MODEL_ID} from "../src/inference-policy.mjs";

function makeDataset(){
 const cases=[];
 for(let i=0;i<8;i++){
  const claims=[0,1,2,3].map(j=>({id:"C"+(j+1),text:"Claim "+(j+1)}));
  const sources=claims.map((claim,j)=>({title:"Source "+i+"-"+j,claims_supported:[claim.id],excerpt:"Verified excerpt for "+claim.id+" in case "+i}));
  const unsupported=i<5;
  const labels=claims.map((claim,j)=>({claim_id:claim.id,verdict:unsupported&&j===0?"not_supported":"supported"}));
  cases.push({
   case_id:"CASE-"+i,case_type:"real",source_post_id:"notion-post-"+i,adjudication_status:"gold",adjudicator_count:2,expected_decision:unsupported?"REJECT":"PASS",expected_claim_assessments:labels,
   post:{title:"Post "+i,caption:"Caption "+i,expected_decision:"LEAKED_DECISION",research:{claims,gold_labels:"LEAKED_GOLD"},slides:[{title:"Slide 1"},{title:"Slide 2"},{title:"Slide 3"},{title:"Slide 4"},{title:"Slide 5"},{title:"Slide 6"}]},
   source_evidence:sources,
   secret_expected_label:"DO_NOT_SEND_THIS_LABEL"
  });
 }
 return {benchmark_version:"1",cases};
}
function okResponse(data){return {ok:true,status:200,text:async()=>JSON.stringify(data)};}
function makeModel(){return {id:PRIMARY_REVIEWER_MODEL_ID,pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},supported_parameters:["response_format"],context_length:131072};}
function modelReviews(dataset){
 return dataset.cases.map(item=>({
  case_id:item.case_id,
  review:{
   decision:item.expected_decision,
   claim_assessments:item.expected_claim_assessments.map((label,j)=>({claim_id:label.claim_id,verdict:label.verdict,rationale:"The mapped evidence was checked against the exact bounded claim wording.",source_titles:[item.source_evidence[j].title],slide_numbers:[j+1]})),
   issues:item.expected_claim_assessments.filter(x=>x.verdict==="not_supported").map(x=>({severity:"major",description:"The mapped source does not support this claim as written.",claim_ids:[x.claim_id],slide_numbers:[1],repairability:"evidence_dependent",target_fields:[]})),
   summary:"Every claim was checked against the supplied source excerpts and slide wording."
  }
 }));
}

test("benchmark preflight accepts the full 6-12 slide carousel range and rejects out-of-range posts",()=>{
 const dataset=makeDataset();
 dataset.cases[0].post.slides=Array.from({length:12},(_,i)=>({title:"Slide "+(i+1)}));
 assert.equal(validateGoldBenchmarkDataset(dataset).posts,8);
 const tooShort=makeDataset();tooShort.cases[0].post.slides=Array.from({length:5},(_,i)=>({title:"Slide "+(i+1)}));
 assert.throws(()=>validateGoldBenchmarkDataset(tooShort),/missing its research claims or slides/);
 const tooLong=makeDataset();tooLong.cases[0].post.slides=Array.from({length:13},(_,i)=>({title:"Slide "+(i+1)}));
 assert.throws(()=>validateGoldBenchmarkDataset(tooLong),/missing its research claims or slides/);
});
test("preflight requires gold adjudication, minimum size, and mapped source excerpts",()=>{
 const dataset=makeDataset();
 assert.deepEqual(validateGoldBenchmarkDataset(dataset),{posts:8,claims:32,unsupported_claims:5});
 const tooSmall=makeDataset();tooSmall.cases.pop();
 assert.throws(()=>validateGoldBenchmarkDataset(tooSmall),/at least 8/);
 const provisional=makeDataset();provisional.cases[0].adjudication_status="provisional";
 assert.throws(()=>validateGoldBenchmarkDataset(provisional),/gold-labelled by at least two/);
 const missingAdjudicators=makeDataset();delete missingAdjudicators.cases[0].adjudicator_count;
 assert.throws(()=>validateGoldBenchmarkDataset(missingAdjudicators),/gold-labelled by at least two/);
 const contradictoryGold=makeDataset();contradictoryGold.cases[0].expected_decision="PASS";
 assert.throws(()=>validateGoldBenchmarkDataset(contradictoryGold),/gold PASS cannot contain/);
 const labelledId=makeDataset();labelledId.cases[0].case_id="REJECT-CASE-0";
 assert.throws(()=>validateGoldBenchmarkDataset(labelledId),/case_id must not encode/);
 const unmapped=makeDataset();unmapped.cases[0].source_evidence[0].claims_supported=[];
 assert.throws(()=>validateGoldBenchmarkDataset(unmapped),/lack mapped excerpt evidence/);
});
test("benchmark prompt example matches the typed reviewer issue contract",()=>{
 const prompt=buildReviewerBatchMessages(makeDataset().cases)[0].content;
 assert.match(prompt,/\\\\\\\"repairability\\\\\\\":\\\\\\\"local_text\\\\\\\"/);
 assert.match(prompt,/\\\\\\\"target_fields\\\\\\\":\\\\\\\[string\\\\\\\]/);
});
test("prompt excludes all human gold labels and adjudication metadata",()=>{
 const dataset=makeDataset();
 const prompt=JSON.stringify(buildReviewerBatchMessages(dataset.cases));
 assert.equal(prompt.includes("expected_decision"),false);
 assert.equal(prompt.includes("expected_claim_assessments"),false);
 assert.equal(prompt.includes("DO_NOT_SEND_THIS_LABEL"),false);
 assert.equal(prompt.includes("adjudicator_count"),false);
 assert.equal(prompt.includes("LEAKED_DECISION"),false);
 assert.equal(prompt.includes("LEAKED_GOLD"),false);
});
test("runs exactly one Gemma inference after zero-price catalog preflight",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;let promptBody="";
 const fetchImpl=async(url,options)=>{
  if(url.endsWith("/models"))return okResponse({data:[makeModel()]});
  inferenceCalls++;promptBody=options.body;
  return okResponse({model:PRIMARY_REVIEWER_MODEL_ID,provider:"test-provider",usage:{prompt_tokens:1000,completion_tokens:1500,total_tokens:2500},choices:[{finish_reason:"stop",message:{content:JSON.stringify({reviews:modelReviews(dataset)})}}]});
 };
 const result=await runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl});
 assert.equal(inferenceCalls,1);assert.equal(result.request_count,1);assert.equal(result.cases.length,8);
 assert.equal(result.cases[0].actual_review.decision,"REJECT");assert.equal(result.cases[5].actual_review.decision,"PASS");
 assert.equal(JSON.stringify(promptBody).includes("DO_NOT_SEND_THIS_LABEL"),false);
 assert.equal(result.usage.total_tokens,2500);
});
test("quota failure makes one inference attempt and never retries",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const fetchImpl=async(url)=>{
  if(url.endsWith("/models"))return okResponse({data:[makeModel()]});
  inferenceCalls++;return {ok:false,status:429,text:async()=>'{"error":{"message":"free-models-per-day quota exhausted"}}'};
 };
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl}),/HTTP 429/);
 assert.equal(inferenceCalls,1);
});
test("preflight failure makes zero network requests",async()=>{
 const dataset=makeDataset();dataset.cases[0].adjudication_status="provisional";let calls=0;
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl:async()=>{calls++;}}),/gold-labelled/);
 assert.equal(calls,0);
});
test("refuses a non-zero-priced or non-JSON-capable model before inference",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const fetchImpl=async(url)=>{
  if(url.endsWith("/models"))return okResponse({data:[{...makeModel(),pricing:{prompt:"0.1",completion:"0"}}]});
  inferenceCalls++;return okResponse({});
 };
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl}),/not zero-priced/);
 assert.equal(inferenceCalls,0);
});
test("refuses identity mismatch without retry",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const fetchImpl=async(url)=>{
  if(url.endsWith("/models"))return okResponse({data:[makeModel()]});
  inferenceCalls++;return okResponse({model:"other/model:free",choices:[{message:{content:"{}"}}]});
 };
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl}),/identity mismatch/);
 assert.equal(inferenceCalls,1);
});
test("max token cap cannot be raised above the predeclared budget",async()=>{
 const dataset=makeDataset();let calls=0;
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",maxTokens:GEMMA_BENCHMARK_MAX_TOKENS+1,fetchImpl:async()=>{calls++;}}),/maxTokens/);
 assert.equal(calls,0);
});

test("refuses models without JSON mode or a sufficiently large context before inference",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const noJson=async url=>url.endsWith("/models")?okResponse({data:[{...makeModel(),supported_parameters:[]}]}):(++inferenceCalls,okResponse({}));
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl:noJson}),/does not advertise JSON/);
 const smallContext=async url=>url.endsWith("/models")?okResponse({data:[{...makeModel(),context_length:32000}]}):(++inferenceCalls,okResponse({}));
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl:smallContext}),/context window is too small/);
 assert.equal(inferenceCalls,0);
});
test("truncated output fails closed after exactly one inference request",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const fetchImpl=async url=>{
  if(url.endsWith("/models"))return okResponse({data:[makeModel()]});
  inferenceCalls++;return okResponse({model:PRIMARY_REVIEWER_MODEL_ID,choices:[{finish_reason:"length",message:{content:"{}"}}]});
 };
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl}),/truncated at max_tokens/);
 assert.equal(inferenceCalls,1);
});
test("malformed reviewer JSON fails closed without a repair request",async()=>{
 const dataset=makeDataset();let inferenceCalls=0;
 const fetchImpl=async url=>{
  if(url.endsWith("/models"))return okResponse({data:[makeModel()]});
  inferenceCalls++;return okResponse({model:PRIMARY_REVIEWER_MODEL_ID,choices:[{finish_reason:"stop",message:{content:"not-json"}}]});
 };
 await assert.rejects(()=>runGemmaReviewerBenchmark({dataset,apiKey:"test-key",fetchImpl}),/not valid JSON/);
 assert.equal(inferenceCalls,1);
});
