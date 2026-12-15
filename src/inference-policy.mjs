export const APPROVED_FREE_MODELS = Object.freeze([
  "meta/muse-ember-1.1:free"
]);

export const APPROVED_REVIEWER_MODELS = Object.freeze([
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
]);

export function selectApprovedFreeModel(catalog, allowlist = APPROVED_FREE_MODELS) {
  const allowed = new Set(allowlist);
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  const candidates = models.filter(model => {
    if (!allowed.has(model?.id)) return false;
    if (!String(model.id).endsWith(":free")) return false;
    if (Number(model.pricing?.prompt) !== 0 || Number(model.pricing?.completion) !== 0) return false;
    const input = model.architecture?.input_modalities || [];
    const output = model.architecture?.output_modalities || [];
    if (!input.includes("text") || !output.includes("text")) return false;
    if (Number(model.context_length || 0) < 16000) return false;
    return true;
  });
  return candidates[0] || null;
}

export function nextInferenceTokenBudget(current,details={}){
 const budget=Math.max(1,Number(current)||1);
 const message=String(details.errorMessage||"");
 if(details.status===400&&/(?:max[_ -]?tokens|context length|token limit|maximum.{0,24}tokens)/i.test(message)){
  return Math.max(3000,Math.floor(budget*.75));
 }
 if(details.kind==="empty"&&(details.finishReason==="length"||(Number.isFinite(Number(details.reasoningTokens))&&Number(details.reasoningTokens)>=budget*.5))){
  return Math.max(6000,Math.floor(budget*.75));
 }
 return budget;
}

export function unsupportedInferenceParameter({status,message,jsonMode,reasoning}={}){
 if(status!==400)return null;
 const text=String(message||"");
 if(jsonMode&&/(response_format|json_object|structured output)/i.test(text)&&/(unsupported|not supported|unknown|invalid|unrecognized)/i.test(text))return "disable_json_mode";
 return null;
}

export function selectIndependentReviewerModel(catalog, generatorModelId, allowlist = APPROVED_REVIEWER_MODELS) {
  const reviewer = selectApprovedFreeModel(catalog, allowlist);
  if (!reviewer || reviewer.id === generatorModelId) return null;
  return reviewer;
}
