import fs from "node:fs/promises";

export const REVIEWER_BENCHMARK_THRESHOLDS=Object.freeze({
 minPosts:10,minClaims:30,minUnsupportedClaims:5,minClaimAccuracy:0.9,minUnsupportedRecall:0.95,minDecisionAccuracy:0.9
});

export function scoreReviewerBenchmark(cases,metadata={}){
 if(!Array.isArray(cases)||cases.length===0)throw new TypeError("Benchmark requires at least one human-labelled case.");
 let totalClaims=0,correctClaims=0,goldUnsupported=0,unsupportedDetected=0,unsupportedFalseAccepts=0,supportedFalseRejects=0;
 let correctDecisions=0,falsePassCases=0,falseRejectCases=0,coveredClaims=0;
 const caseResults=[],seenCaseIds=new Set();
 for(const item of cases){
  if(!item||typeof item.case_id!=="string"||!["PASS","REJECT"].includes(item.expected_decision)||!Array.isArray(item.expected_claim_assessments)||!item.expected_claim_assessments.length)throw new TypeError("Each benchmark case needs case_id, expected_decision and human-labelled expected_claim_assessments.");
  if(seenCaseIds.has(item.case_id))throw new TypeError("Duplicate benchmark case_id: "+item.case_id+".");
  seenCaseIds.add(item.case_id);
  const expected=new Map();
  for(const claim of item.expected_claim_assessments){
   if(!claim||typeof claim.claim_id!=="string"||!["supported","not_supported"].includes(claim.verdict)||expected.has(claim.claim_id))throw new TypeError("Invalid or duplicate human label in case "+item.case_id+".");
   expected.set(claim.claim_id,claim.verdict);
  }
  const actualItems=Array.isArray(item.actual_review?.claim_assessments)?item.actual_review.claim_assessments:[];
  const actual=new Map();
  let duplicate=false,unexpected=0;
  for(const claim of actualItems){
   if(!claim||typeof claim.claim_id!=="string"||!["supported","not_supported"].includes(claim.verdict)||actual.has(claim.claim_id)){duplicate=true;continue;}
   if(!expected.has(claim.claim_id)){unexpected++;duplicate=true;continue;}
   actual.set(claim.claim_id,claim.verdict);
  }
  let caseCorrect=0,caseFalseAccepts=0,caseSupportedFalseRejects=0;
  for(const [id,gold] of expected){
   totalClaims++;
   if(gold==="not_supported")goldUnsupported++;
   const observed=actual.get(id);
   if(observed!==undefined)coveredClaims++;
   if(observed===gold){correctClaims++;caseCorrect++;}
   if(gold==="not_supported"&&observed==="not_supported")unsupportedDetected++;
   if(gold==="not_supported"&&observed==="supported"){unsupportedFalseAccepts++;caseFalseAccepts++;}
   if(gold==="supported"&&observed==="not_supported"){supportedFalseRejects++;caseSupportedFalseRejects++;}
  }
  const actualDecision=item.actual_review?.decision;
  const decisionCorrect=actualDecision===item.expected_decision&&!duplicate&&actual.size===expected.size&&[...expected.keys()].every(id=>actual.has(id));
  if(decisionCorrect)correctDecisions++;
  if(item.expected_decision==="REJECT"&&actualDecision==="PASS")falsePassCases++;
  if(item.expected_decision==="PASS"&&actualDecision==="REJECT")falseRejectCases++;
  caseResults.push({case_id:item.case_id,decision_correct:decisionCorrect,duplicate_or_malformed_assessment:duplicate,unexpected_assessments:unexpected,expected_claims:expected.size,covered_claims:[...expected.keys()].filter(id=>actual.has(id)).length,claim_accuracy:caseCorrect/expected.size,unsupported_false_accepts:caseFalseAccepts,supported_false_rejects:caseSupportedFalseRejects});
 }
 const posts=cases.length;
 const claimAccuracy=correctClaims/totalClaims;
 const unsupportedRecall=goldUnsupported?unsupportedDetected/goldUnsupported:1;
 const decisionAccuracy=correctDecisions/posts;
 const coverage=coveredClaims/totalClaims;
 const thresholds=REVIEWER_BENCHMARK_THRESHOLDS;
 const sampleReady=posts>=thresholds.minPosts&&totalClaims>=thresholds.minClaims&&goldUnsupported>=thresholds.minUnsupportedClaims;
 const releaseGatePass=sampleReady&&falsePassCases===0&&unsupportedFalseAccepts===0&&claimAccuracy>=thresholds.minClaimAccuracy&&unsupportedRecall>=thresholds.minUnsupportedRecall&&decisionAccuracy>=thresholds.minDecisionAccuracy&&coverage===1;
 return {
  metadata:{benchmark_version:metadata.benchmark_version||null,model:metadata.model||null,reviewer_contract_version:metadata.reviewer_contract_version||null,provider:metadata.provider||null,usage:metadata.usage||null,request_count:metadata.request_count??null,requested_max_tokens:metadata.requested_max_tokens??null},
  sample:{posts,claims:totalClaims,gold_unsupported_claims:goldUnsupported,coverage},
  metrics:{claim_accuracy:claimAccuracy,unsupported_recall:unsupportedRecall,unsupported_false_accepts:unsupportedFalseAccepts,supported_false_rejects:supportedFalseRejects,decision_accuracy:decisionAccuracy,false_pass_cases:falsePassCases,false_reject_cases:falseRejectCases},
  thresholds,sample_ready_for_pilot_decision:sampleReady,release_gate_pass:releaseGatePass,case_results:caseResults
 };
}

async function main(){
 const inputIndex=process.argv.indexOf("--input");
 if(inputIndex<0||!process.argv[inputIndex+1])throw new Error("Usage: npm run benchmark:reviewer -- --input <human-labelled-benchmark.json>");
 const raw=JSON.parse(await fs.readFile(process.argv[inputIndex+1],"utf8"));
 const result=scoreReviewerBenchmark(raw.cases,raw);
 process.stdout.write(JSON.stringify(result,null,2)+"\n");
 if(!result.release_gate_pass)process.exitCode=1;
}
if(import.meta.url===new URL(process.argv[1]||"", "file:").href)await main();
