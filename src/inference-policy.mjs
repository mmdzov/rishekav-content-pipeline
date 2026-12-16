// Explicit, ordered generation allowlist. Muse Ember remains preferred when
// its exact free endpoint is advertised; Nemotron 3.5 Lightning is the
// independently verified free text-generation fallback.
export const APPROVED_FREE_MODELS = Object.freeze([
  "meta/muse-ember-1.1:free",
  "nvidia/nemotron-3.5-lightning:free"
]);

export const PRIMARY_REVIEWER_MODEL_ID = "google/gemma-4-26b-a4b-it:free";

export const APPROVED_REVIEWER_MODELS = Object.freeze([
  PRIMARY_REVIEWER_MODEL_ID,
  "nvidia/nemotron-3.5-lightning:free"
]);

export function inspectApprovedModelCatalog(catalog, allowlist = APPROVED_FREE_MODELS, { minContextLength = 16000 } = {}) {
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  return allowlist.map(id => {
    const model = models.find(candidate => candidate?.id === id) || null;
    const input = model?.architecture?.input_modalities || [];
    const output = model?.architecture?.output_modalities || [];
    const checks = {
      listed: Boolean(model),
      free_variant: id.endsWith(":free"),
      prompt_zero: model ? Number(model.pricing?.prompt) === 0 : false,
      completion_zero: model ? Number(model.pricing?.completion) === 0 : false,
      text_input: input.includes("text"),
      text_output: output.includes("text"),
      context_sufficient: model ? Number(model.context_length || 0) >= minContextLength : false
    };
    const failures = Object.entries(checks).filter(([, passed]) => !passed).map(([name]) => name);
    return {
      id,
      eligible: failures.length === 0,
      context_length: model?.context_length ?? null,
      checks,
      failures
    };
  });
}

export function selectApprovedFreeModel(catalog, allowlist = APPROVED_FREE_MODELS) {
  const diagnostics = inspectApprovedModelCatalog(catalog, allowlist);
  const selected = diagnostics.find(item => item.eligible);
  if (!selected) return null;
  return catalog.data.find(model => model?.id === selected.id) || null;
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


// Nemotron 3.5 Lightning's free endpoint does not support response_format.
// Keep reasoning enabled but bound it so the shared completion budget leaves
// enough room for the visible JSON payload.
export function generationRequestOptions(modelId) {
  if (modelId === "nvidia/nemotron-3.5-lightning:free") {
    return { jsonMode: false, reasoning: { max_tokens: 512 } };
  }
  return { jsonMode: true, reasoning: { effort: "low" } };
}


// Repair requests need visible output too: cap reasoning more tightly than
// initial generation so the complete corrected JSON can fit in the response.
export function generationRepairRequestOptions(modelId) {
  const options = generationRequestOptions(modelId);
  if (modelId === "nvidia/nemotron-3.5-lightning:free") {
    return { ...options, reasoning: { max_tokens: 256 } };
  }
  return options;
}


// Structural repair can return the full carousel and research object, so it
// receives a larger visible-output allowance while keeping reasoning bounded.
export const STRUCTURAL_REPAIR_MAX_TOKENS = 12000;
export function structuralRepairRequestOptions(modelId) {
  const options = generationRepairRequestOptions(modelId);
  if (modelId === "nvidia/nemotron-3.5-lightning:free") {
    return { ...options, reasoning: { max_tokens: 256 } };
  }
  return options;
}

// Language repair rewrites only a few reader-facing strings. Keep reasoning
// tightly bounded so the shared completion cap is available for clean Persian text.
export function languageRepairRequestOptions(modelId) {
  const options = generationRepairRequestOptions(modelId);
  if (modelId === "nvidia/nemotron-3.5-lightning:free") {
    return { ...options, reasoning: { max_tokens: 128 } };
  }
  return options;
}

// A second language-only pass is reserved for fields that remain contaminated
// after the first targeted repair. Keep reasoning bounded to leave room for text.
export function languageRepairRetryRequestOptions(modelId) {
  const options = generationRepairRequestOptions(modelId);
  if (modelId === "nvidia/nemotron-3.5-lightning:free") {
    return { ...options, reasoning: { max_tokens: 128 } };
  }
  return options;
}


// Retry only the explicitly identified upstream shared-pool 429 from the
// primary reviewer. Account-level quotas and other failures remain fail-closed.
export const PRIMARY_REVIEWER_RETRY_DELAYS_MS = Object.freeze([5000, 15000]);
export function primaryReviewerRetryDelay(error, retryIndex) {
  if (error?.status !== 429) return null;
  if (String(error?.metadata?.limit_source || "") !== "upstream_provider_shared_pool") return null;
  if (String(error?.metadata?.provider_error_code || "") !== "429") return null;
  return PRIMARY_REVIEWER_RETRY_DELAYS_MS[retryIndex] ?? null;
}
