import test from "node:test";
import assert from "node:assert/strict";
import {nextInferenceTokenBudget,unsupportedInferenceParameter,selectApprovedFreeModel,selectIndependentReviewerModel,selectIndependentReviewerModels,APPROVED_FREE_MODELS,APPROVED_REVIEWER_MODELS} from "../src/inference-policy.mjs";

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
test("selects only the explicitly approved, zero-priced text model",()=>{
 const catalog={data:[
  {id:"openrouter/free",pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:100000},
  {id:"nvidia/nemotron-3.5-lightning:free",pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:100000},
  {id:approvedId,pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000}
 ]};
 assert.equal(selectApprovedFreeModel(catalog)?.id,approvedId);
});
test("fails closed when the approved model is missing, paid, multimodal-only or too small",()=>{
 const base={id:approvedId,pricing:{prompt:"0",completion:"0"},architecture:{input_modalities:["text"],output_modalities:["text"]},context_length:32000};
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
