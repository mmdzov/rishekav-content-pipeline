import test from "node:test";
import {readFile} from "node:fs/promises";
import assert from "node:assert/strict";
import {nextInferenceTokenBudget,unsupportedInferenceParameter,selectApprovedFreeModel,inspectApprovedModelCatalog,selectIndependentReviewerModel,selectIndependentReviewerModels,APPROVED_FREE_MODELS,APPROVED_REVIEWER_MODELS,generationRequestOptions,generationRepairRequestOptions,structuralRepairRequestOptions,STRUCTURAL_REPAIR_MAX_TOKENS,languageRepairRequestOptions,languageRepairRetryRequestOptions,primaryReviewerRetryDelay} from "../src/inference-policy.mjs";

test("timeouts and transient errors keep the current token budget",()=>{
 assert.equal(nextInferenceTokenBudget(4000,{errorName:"TimeoutError"}),4000);
 assert.equal(nextInferenceTokenBudget(4000,{status:429}),4000);
 assert.equal(nextInferenceTokenBudget(12000,{status:503}),12000);
});

test("reduces budget when empty output indicates reasoning or token exhaustion",()=>{
 assert.equal(nextInferenceTokenBudget(12000,{kind:"empty",finishReason:"length"}),9000);
 assert.equal(nextInferenceTokenBudget(12000,{kind:"empty",reasoningTokens:7000}),9000);
 assert.equal(nextInferenceTokenBudget(4000,{kind:"empty",finishReason:"stop",reasoningTokens:100}),4000);
 assert.equal(nextInferenceTokenBudget(7000,{kind:"empty",finishReason:"length"}),6000);
});

test("reduces budget after explicit context or max-token rejection",()=>{
 assert.equal(nextInferenceTokenBudget(12000,{status:400,errorMessage:"maximum context length exceeded"}),9000);
 assert.equal(nextInferenceTokenBudget(4000,{status:400,errorMessage:"max_tokens is too large"}),3000);
 assert.equal(nextInferenceTokenBudget(4000,{status:400,errorMessage:"invalid model id"}),4000);
});

test("never disables reasoning; falls back only for explicitly unsupported JSON mode",()=>{
 assert.equal(unsupportedInferenceParameter({status:400,message:"Reasoning is mandatory for this endpoint and cannot be disabled.",reasoning:true}),null);
 assert.equal(unsupportedInferenceParameter({status:400,message:"unsupported parameter: reasoning",reasoning:true}),null);
 assert.equal(unsupportedInferenceParameter({status:400,message:"response_format json_object not supported",jsonMode:true}),"disable_json_mode");
 assert.equal(unsupportedInferenceParameter({status:429,message:"reasoning unsupported",reasoning:true}),null);
 assert.equal(unsupportedInferenceParameter({status:400,message:"invalid model id",reasoning:true,jsonMode:true}),null);
});


const approvedId=APPROVED_FREE_MODELS[0];
const model=(id,overrides={})=>({id,pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000,...overrides});
test("selects only explicitly approved zero-priced text models in configured priority order",()=>{
 const catalog={data:[
  model("openrouter/free"),
  model("nvidia/nemotron-3.5-lightning:free",{context_length:1000000}),
  model(approvedId)
 ]};
 assert.equal(selectApprovedFreeModel(catalog)?.id,approvedId);
 assert.equal(selectApprovedFreeModel({data:catalog.data.slice(0,2)})?.id,"nvidia/nemotron-3.5-lightning:free");
});
test("explains each exact catalog rejection instead of returning an opaque null",()=>{
 const diagnostics=inspectApprovedModelCatalog({data:[
  model(approvedId,{pricing:{prompt:"0.000001",completion:"0"}}),
  model("nvidia/nemotron-3.5-lightning:free",{architecture:{input_modalities:["image"],output_modalities:["text"]}})
 ]});
 assert.equal(diagnostics[0].eligible,false);
 assert.deepEqual(diagnostics[0].failures,["prompt_zero"]);
 assert.equal(diagnostics[1].eligible,false);
 assert.deepEqual(diagnostics[1].failures,["text_input"]);
 assert.equal(inspectApprovedModelCatalog({data:[]})[0].failures.includes("listed"),true);
});
test("fails closed when the approved model is missing, paid, multimodal-only or too small",()=>{
 const base=model(approvedId);
 assert.equal(selectApprovedFreeModel({data:[]}),null);
 assert.equal(selectApprovedFreeModel({data:[{...base,pricing:{prompt:"0.000001",completion:"0"}}]}),null);
 assert.equal(selectApprovedFreeModel({data:[{...base,architecture:{input_modalities:["image"],output_modalities:["text"]}}]}),null);
 assert.equal(selectApprovedFreeModel({data:[{...base,context_length:8000}]}),null);
});
test("never accepts a different model even if the catalog marks it free",()=>{
 const other={id:"other/model:free",pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000};
 assert.equal(selectApprovedFreeModel({data:[other]}),null);
});


test("selects a distinct explicitly approved zero-priced reviewer model", () => {
 const generator={id:APPROVED_FREE_MODELS[0],pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000};
 const reviewer={id:APPROVED_REVIEWER_MODELS[0],pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:262144};
 const catalog={data:[generator,reviewer]};
 assert.equal(selectIndependentReviewerModel(catalog,generator.id)?.id,reviewer.id);
 assert.equal(selectIndependentReviewerModel({data:[generator]},generator.id),null);
 assert.equal(selectIndependentReviewerModel({data:[reviewer]},reviewer.id),null);
 assert.equal(selectIndependentReviewerModel(catalog,generator.id,APPROVED_FREE_MODELS),null);
});

test("reviewer selection rejects paid or non-text reviewer endpoints", () => {
 const generatorId=APPROVED_FREE_MODELS[0];
 const reviewerId=APPROVED_REVIEWER_MODELS[0];
 const base={id:reviewerId,pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:262144};
 assert.equal(selectIndependentReviewerModel({data:[{...base,pricing:{prompt:"0.01",completion:"0"}}]},generatorId),null);
 assert.equal(selectIndependentReviewerModel({data:[{...base,architecture:{input_modalities:["image"],output_modalities:["text"]}}]},generatorId),null);
});


test("returns approved independent reviewer models in configured priority order", () => {
 const generator={id:APPROVED_FREE_MODELS[0],pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000};
 const first={id:APPROVED_REVIEWER_MODELS[0],pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:262144};
 const second={id:APPROVED_REVIEWER_MODELS[1],pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:1000000};
 const selected=selectIndependentReviewerModels({data:[second,generator,first]},generator.id);
 assert.deepEqual(selected.map(model=>model.id),APPROVED_REVIEWER_MODELS);
});


import {createInferenceBudget,reserveInferenceRequest,recordInferenceUsage,inferenceBudgetSnapshot,classifyInferenceFailure} from "../src/inference-budget.mjs";
test("enforces nine requests and 52,000 aggregate requested tokens",()=>{const b=createInferenceBudget();for(let i=0;i<9;i++)reserveInferenceRequest(b,1);assert.equal(b.requests,9);assert.throws(()=>reserveInferenceRequest(b,1),/request budget exhausted/);const tokens=createInferenceBudget();reserveInferenceRequest(tokens,52000);assert.equal(tokens.requestedTokens,52000);assert.throws(()=>reserveInferenceRequest(tokens,1),/requested-token budget exhausted/);});
test("rejects request before exceeding aggregate requested tokens",()=>{const b=createInferenceBudget();reserveInferenceRequest(b,12000);reserveInferenceRequest(b,7000);reserveInferenceRequest(b,7000);assert.throws(()=>reserveInferenceRequest(b,33001),/requested-token budget exhausted/);assert.equal(b.requests,3);});
test("records provider-reported token usage",()=>{const b=createInferenceBudget();recordInferenceUsage(b,{prompt_tokens:100,completion_tokens:40,total_tokens:140});recordInferenceUsage(b,{prompt_tokens:50,completion_tokens:20});assert.deepEqual(inferenceBudgetSnapshot(b),{requests:0,maxRequests:9,requestedTokens:0,maxRequestedTokens:52000,promptTokens:150,completionTokens:60,totalTokens:210});});
test("rejects invalid reservation without mutating budget",()=>{const b=createInferenceBudget();assert.throws(()=>reserveInferenceRequest(b,0),/positive integer/);assert.equal(b.requests,0);});
test("classifies quota and timeout errors for fail-fast handling",()=>{assert.equal(classifyInferenceFailure({status:429,message:"Too Many Requests"}),"quota_or_rate_limit");assert.equal(classifyInferenceFailure({status:403,metadata:{provider_code:"free-models-per-day"}}),"quota_or_rate_limit");assert.equal(classifyInferenceFailure({name:"TimeoutError"}),"ambiguous_timeout");assert.equal(classifyInferenceFailure({status:503}),"provider_server_error");});


test("uses bounded reasoning and omits unsupported JSON mode for free Nemotron",()=>{
 assert.deepEqual(generationRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:512}});
});
test("preserves JSON mode and low reasoning for the preferred Muse endpoint",()=>{
 assert.deepEqual(generationRequestOptions("meta/muse-ember-1.1:free"),{jsonMode:true,reasoning:{effort:"low"}});
});

test("uses tighter reasoning and no JSON mode for Nemotron repair requests",()=>{
 assert.deepEqual(generationRepairRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:256}});
});
test("allocates a larger bounded output budget for structural repair",()=>{
 assert.equal(STRUCTURAL_REPAIR_MAX_TOKENS,12000);
 assert.deepEqual(structuralRepairRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:256}});
 assert.deepEqual(structuralRepairRequestOptions("meta/muse-ember-1.1:free"),{jsonMode:true,reasoning:{effort:"low"}});
});
test("uses a tightly bounded reasoning budget for Persian language repair",()=>{
 assert.deepEqual(languageRepairRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:128}});
 assert.deepEqual(languageRepairRetryRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:128}});
});
test("retains Muse repair request policy",()=>{
 assert.deepEqual(generationRepairRequestOptions("meta/muse-ember-1.1:free"),{jsonMode:true,reasoning:{effort:"low"}});
});

test("uses the same tightly bounded reasoning cap for a second targeted Persian repair",()=>{
 assert.deepEqual(languageRepairRetryRequestOptions("nvidia/nemotron-3.5-lightning:free"),{jsonMode:false,reasoning:{max_tokens:128}});
});
test("preserves Muse JSON policy for a second targeted Persian repair",()=>{
 assert.deepEqual(languageRepairRetryRequestOptions("meta/muse-ember-1.1:free"),{jsonMode:true,reasoning:{effort:"low"}});
});


test("retries only a primary reviewer upstream shared-pool 429 with bounded delays",()=>{
 const sharedPool={status:429,metadata:{limit_source:"upstream_provider_shared_pool",provider_error_code:"429"}};
 assert.equal(primaryReviewerRetryDelay(sharedPool,0),5000);
 assert.equal(primaryReviewerRetryDelay(sharedPool,1),15000);
 assert.equal(primaryReviewerRetryDelay(sharedPool,2),null);
});
test("does not retry account quotas, generic 429s, or other provider failures",()=>{
 assert.equal(primaryReviewerRetryDelay({status:429,metadata:{limit_source:"account",provider_error_code:"429"}},0),null);
 assert.equal(primaryReviewerRetryDelay({status:429,message:"Too many requests"},0),null);
 assert.equal(primaryReviewerRetryDelay({status:503,metadata:{limit_source:"upstream_provider_shared_pool",provider_error_code:"503"}},0),null);
});

test("generator imports every language-repair policy it invokes", async()=>{
 const source=await readFile(new URL("../src/generate-post.mjs",import.meta.url),"utf8");
 const match=source.match(/import\s*\{([^}]+)\}\s*from\s*["']\.\/inference-policy\.mjs["']/);
 assert.ok(match,"generate-post must have an explicit inference-policy import");
 const imported=new Set(match[1].split(",").map(name=>name.trim()));
 assert.ok(imported.has("languageRepairRequestOptions"),"first language repair policy must be imported");
 assert.ok(imported.has("languageRepairRetryRequestOptions"),"language repair retry policy must be imported");
});


test("structured JSON repair reserves 12k tokens and rejects truncated output before parsing", async()=>{
 const source=await readFile(new URL("../src/generate-post.mjs",import.meta.url),"utf8");
 assert.match(source,/\],12000,\{\.\.\.generationRepairRequestOptions\(selectedModel\.id\),stage:"structured_output_repair"\}\);/);
 assert.match(source,/if\(repaired\.finishReason==="length"\)throw Error\("Structured JSON repair response was truncated/);
});
