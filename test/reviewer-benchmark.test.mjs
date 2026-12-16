import test from "node:test";
import assert from "node:assert/strict";
import {scoreReviewerBenchmark,REVIEWER_BENCHMARK_THRESHOLDS} from "../src/reviewer-benchmark.mjs";

const makeCase=(id,expected,actual)=>({case_id:id,expected_decision:expected,expected_claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"not_supported"}],actual_review:actual});
test("benchmark metrics detect a false approval on unsupported evidence",()=>{
 const result=scoreReviewerBenchmark([makeCase("one","REJECT",{decision:"PASS",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"supported"}]})]);
 assert.equal(result.metrics.unsupported_false_accepts,1);
 assert.equal(result.metrics.false_pass_cases,1);
 assert.equal(result.release_gate_pass,false);
});
test("benchmark metrics distinguish false rejection from false acceptance",()=>{
 const result=scoreReviewerBenchmark([makeCase("one","PASS",{decision:"REJECT",claim_assessments:[{claim_id:"C1",verdict:"not_supported"},{claim_id:"C2",verdict:"not_supported"}]})]);
 assert.equal(result.metrics.supported_false_rejects,1);
 assert.equal(result.metrics.unsupported_false_accepts,0);
 assert.equal(result.metrics.false_reject_cases,1);
});
test("missing and duplicate assessments reduce coverage and decision correctness",()=>{
 const result=scoreReviewerBenchmark([makeCase("one","PASS",{decision:"PASS",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C1",verdict:"supported"}]})]);
 assert.equal(result.sample.coverage,0.5);
 assert.equal(result.case_results[0].duplicate_or_malformed_assessment,true);
 assert.equal(result.case_results[0].decision_correct,false);
});
test("release gate cannot pass on a tiny sample even with perfect metrics",()=>{
 const result=scoreReviewerBenchmark([makeCase("one","REJECT",{decision:"REJECT",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"not_supported"}]})]);
 assert.equal(result.sample_ready_for_pilot_decision,false);
 assert.equal(result.release_gate_pass,false);
 assert.equal(REVIEWER_BENCHMARK_THRESHOLDS.minPosts,10);
});
test("rejects empty or malformed human-labelled benchmark data",()=>{
 assert.throws(()=>scoreReviewerBenchmark([]),/at least one/);
 assert.throws(()=>scoreReviewerBenchmark([{case_id:"x",expected_decision:"PASS",expected_claim_assessments:[]}]),/human-labelled/);
});
