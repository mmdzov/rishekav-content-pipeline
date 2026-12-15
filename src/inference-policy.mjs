export const APPROVED_FREE_MODELS = Object.freeze([
  "meta/muse-ember-1.1:free"
]);

export const PRIMARY_REVIEWER_MODEL_ID = "google/gemma-4-26b-a4b-it:free";

export const APPROVED_REVIEWER_MODELS = Object.freeze([
  PRIMARY_REVIEWER_MODEL_ID,
  "nvidia/nemotron-3.5-lightning:free"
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

export function selectIndependentReviewerModels(catalog, generatorModelId, allowlist = APPROVED_REVIEWER_MODELS) {
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  const selected = [];
  for (const id of allowlist) {
    if (id === generatorModelId) continue;
    const candidate = models.find(model => model?.id === id);
    if (!candidate) continue;
    const approved = selectApprovedFreeModel({ data: [candidate] }, [id]);
    if (approved) selected.push(approved);
  }
  return selected;
}

// Only the explicitly designated primary reviewer may issue a final PASS.
export function enforcePrimaryReviewerDecision(modelId, review) {
  if (modelId === PRIMARY_REVIEWER_MODEL_ID || review?.decision !== "PASS") return review;
  return {
    ...review,
    decision: "REJECT",
    issues: [
      ...(Array.isArray(review.issues) ? review.issues : []),
      {
        severity: "major",
        description: "The primary independent reviewer was unavailable; fallback model is screening-only and cannot approve publication."
      }
    ],
    summary: "Screening-only review completed. Primary-reviewer approval is still required."
  };
}
