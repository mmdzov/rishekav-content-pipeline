// Bound the complete worst-case Shadow path: generation, JSON repair, one
// structural repair, evidence recovery, and up to three primary-reviewer attempts.
// The language-repair path uses one first pass plus one targeted retry instead
// of structural repair, and remains below the same ceiling.
export const MAX_INFERENCE_REQUESTS_PER_RUN=8;
export const MAX_REQUESTED_TOKENS_PER_RUN=46000;
export function createInferenceBudget({maxRequests=MAX_INFERENCE_REQUESTS_PER_RUN,maxRequestedTokens=MAX_REQUESTED_TOKENS_PER_RUN}={}){return{maxRequests,maxRequestedTokens,requests:0,requestedTokens:0,promptTokens:0,completionTokens:0,totalTokens:0};}
export function reserveInferenceRequest(budget,maxTokens,stage="unspecified"){
 const tokens=Number(maxTokens);if(!Number.isInteger(tokens)||tokens<1)throw new TypeError("Inference max_tokens must be a positive integer.");
 if(budget.requests+1>budget.maxRequests)throw new Error("Inference request budget exhausted before stage: "+stage);
 if(budget.requestedTokens+tokens>budget.maxRequestedTokens)throw new Error("Inference requested-token budget exhausted before stage: "+stage);
 budget.requests++;budget.requestedTokens+=tokens;return{request:budget.requests,maxTokens:tokens,stage};
}
export function recordInferenceUsage(budget,usage={}){const prompt=Number(usage.prompt_tokens)||0,completion=Number(usage.completion_tokens)||0,total=Number(usage.total_tokens)||prompt+completion;budget.promptTokens+=prompt;budget.completionTokens+=completion;budget.totalTokens+=total;return inferenceBudgetSnapshot(budget);}
export function classifyInferenceFailure(error={}){const code=String(error.metadata?.provider_code||error.metadata?.code||"");if(error.status===429||/free-models-per-day|quota|rate.?limit/i.test(code+" "+String(error.message||"")))return"quota_or_rate_limit";if(error.name==="TimeoutError")return"ambiguous_timeout";return"non_retryable";}
export function inferenceBudgetSnapshot(budget){return{requests:budget.requests,maxRequests:budget.maxRequests,requestedTokens:budget.requestedTokens,maxRequestedTokens:budget.maxRequestedTokens,promptTokens:budget.promptTokens,completionTokens:budget.completionTokens,totalTokens:budget.totalTokens};}
