// Bound the combined worst-case Shadow path: generation, JSON syntax repair,
// first and retry Persian repair, structural repair, evidence recovery, and
// up to three primary-reviewer attempts. The ceiling is deliberately finite.
export const MAX_INFERENCE_REQUESTS_PER_RUN=9;
export const MAX_REQUESTED_TOKENS_PER_RUN=52000;
export function createInferenceBudget({maxRequests=MAX_INFERENCE_REQUESTS_PER_RUN,maxRequestedTokens=MAX_REQUESTED_TOKENS_PER_RUN}={}){return{maxRequests,maxRequestedTokens,requests:0,requestedTokens:0,promptTokens:0,completionTokens:0,totalTokens:0};}
export function reserveInferenceRequest(budget,maxTokens,stage="unspecified"){
 const tokens=Number(maxTokens);if(!Number.isInteger(tokens)||tokens<1)throw new TypeError("Inference max_tokens must be a positive integer.");
 if(budget.requests+1>budget.maxRequests)throw new Error("Inference request budget exhausted before stage: "+stage);
 if(budget.requestedTokens+tokens>budget.maxRequestedTokens)throw new Error("Inference requested-token budget exhausted before stage: "+stage);
 budget.requests++;budget.requestedTokens+=tokens;return{request:budget.requests,maxTokens:tokens,stage};
}
export function recordInferenceUsage(budget,usage={}){const prompt=Number(usage.prompt_tokens)||0,completion=Number(usage.completion_tokens)||0,total=Number(usage.total_tokens)||prompt+completion;budget.promptTokens+=prompt;budget.completionTokens+=completion;budget.totalTokens+=total;return inferenceBudgetSnapshot(budget);}
// Diagnostic taxonomy only: classification never authorizes a retry. The only
// automatic inference retry remains the separately gated primary-reviewer
// shared-pool 429 policy in inference-policy.mjs.
export function classifyInferenceFailure(error={}){
 const code=String(error.metadata?.provider_code||error.metadata?.code||error.metadata?.provider_error_code||"");
 const message=String(error.message||"");
 const status=Number(error.status);
 if(status===429||/free-models-per-day|quota|rate.?limit/i.test(code+" "+message))return"quota_or_rate_limit";
 if(error.name==="TimeoutError"||error.name==="AbortError"||status===408)return"ambiguous_timeout";
 if(error.name==="EmptyModelResponse")return"empty_model_response";
 if(error.name==="SyntaxError")return"malformed_model_output";
 if(/returned non-JSON HTTP/i.test(message))return"invalid_provider_response";
 if(status>=500&&status<=599)return"provider_server_error";
 if(error.name==="TypeError"&&(!Number.isFinite(status)||status===0))return"network_failure_ambiguous";
 if(status>=400&&status<=499)return"request_rejected";
 if(Number.isFinite(status)&&status>=200&&status<300&&/non-JSON/i.test(message))return"invalid_provider_response";
 return"unknown_failure";
}
export function inferenceBudgetSnapshot(budget){return{requests:budget.requests,maxRequests:budget.maxRequests,requestedTokens:budget.requestedTokens,maxRequestedTokens:budget.maxRequestedTokens,promptTokens:budget.promptTokens,completionTokens:budget.completionTokens,totalTokens:budget.totalTokens};}
