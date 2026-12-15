import test from "node:test";
import assert from "node:assert/strict";
import {nextInferenceTokenBudget,unsupportedInferenceParameter} from "../src/inference-policy.mjs";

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

test("falls back only for explicitly unsupported reasoning or JSON parameters",()=>{
 assert.equal(unsupportedInferenceParameter({status:400,message:"unsupported parameter: reasoning",reasoning:true}),"disable_reasoning");
 assert.equal(unsupportedInferenceParameter({status:400,message:"response_format json_object not supported",jsonMode:true}),"disable_json_mode");
 assert.equal(unsupportedInferenceParameter({status:429,message:"reasoning unsupported",reasoning:true}),null);
 assert.equal(unsupportedInferenceParameter({status:400,message:"invalid model id",reasoning:true,jsonMode:true}),null);
});
