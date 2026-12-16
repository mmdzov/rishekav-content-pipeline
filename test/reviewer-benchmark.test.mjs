import test from "node:test";
import assert from "node:assert/strict";
import {spawnSync} from "node:child_process";
import {mkdtemp,writeFile,rm} from "node:fs/promises";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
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

test("rejects duplicate benchmark case IDs",()=>{
 const item=makeCase("duplicate","REJECT",{decision:"REJECT",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"not_supported"}]});
 assert.throws(()=>scoreReviewerBenchmark([item,item]),/Duplicate benchmark case_id/);
});
test("CLI reads a local file, emits JSON, and fails closed on an undersized pilot",async()=>{
 const directory=await mkdtemp(join(tmpdir(),"rishekav-reviewer-benchmark-"));
 const input=join(directory,"benchmark.json");
 try{
  await writeFile(input,JSON.stringify({cases:[makeCase("local","REJECT",{decision:"REJECT",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"not_supported"}]})]}));
  const script=fileURLToPath(new URL("../src/reviewer-benchmark.mjs",import.meta.url));
  const run=spawnSync(process.execPath,[script,"--input",input],{encoding:"utf8"});
  assert.equal(run.status,1,run.stderr);
  const output=JSON.parse(run.stdout);
  assert.equal(output.sample.posts,1);
  assert.equal(output.release_gate_pass,false);
 }finally{
  await rm(directory,{recursive:true,force:true});
 }
});

test("score report preserves model identity, contract version, request budget and provider usage",()=>{
 const metadata={benchmark_version:"1",model:"google/gemma-4-26b-a4b-it:free",reviewer_contract_version:"2.1.0",provider:"test-provider",usage:{prompt_tokens:1200,completion_tokens:800,total_tokens:2000},request_count:1,requested_max_tokens:6000};
 const result=scoreReviewerBenchmark([makeCase("one","REJECT",{decision:"REJECT",claim_assessments:[{claim_id:"C1",verdict:"supported"},{claim_id:"C2",verdict:"not_supported"}]})],metadata);
 assert.deepEqual(result.metadata,metadata);
});
