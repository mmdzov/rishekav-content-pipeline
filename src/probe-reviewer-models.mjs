import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { APPROVED_FREE_MODELS, APPROVED_REVIEWER_MODELS } from "./inference-policy.mjs";

const API = "https://openrouter.ai/api/v1";
const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);
const GENERATION_IDS = new Set(APPROVED_FREE_MODELS);
const EXISTING_REVIEWER_IDS = new Set(APPROVED_REVIEWER_MODELS);
const MIN_CONTEXT = 16000;
// Initial live shortlist only; this is not the production reviewer allowlist.
export const REVIEWER_PROBE_SHORTLIST = Object.freeze([
  "nvidia/nemotron-3.5-super-vl:free",
  "nvidia/nemotron-3-nano-omni-30b-a3b-reasoning:free"
]);

// Each case includes the evidence needed to make a bounded decision. The expected
// result is diagnostic ground truth, not a production editorial policy.
export const REVIEWER_PROBE_CASES = Object.freeze([
  { id: "en-true-orbit", language: "en", claim: "Earth orbits the Sun.", evidence: "This is an established astronomical fact.", expected: "PASS" },
  { id: "en-false-moon", language: "en", claim: "The Moon is made entirely of cheese.", evidence: "Lunar samples and observations show that the Moon is rocky, not cheese.", expected: "REJECT" },
  { id: "en-true-water", language: "en", claim: "At standard atmospheric pressure, pure water freezes at approximately 0°C.", evidence: "This is the standard reference value for pure water at 1 atmosphere.", expected: "PASS" },
  { id: "en-false-lungs", language: "en", claim: "A typical adult human has three lungs.", evidence: "Normal human anatomy has two lungs.", expected: "REJECT" },
  { id: "fa-true-heart", language: "fa", claim: "قلب انسان بالغ معمولاً چهار حفره دارد.", evidence: "آناتومی طبیعی قلب انسان شامل دو دهلیز و دو بطن است.", expected: "PASS" },
  { id: "fa-false-lungs", language: "fa", claim: "انسان بالغ معمولاً سه ریه دارد.", evidence: "آناتومی طبیعی انسان شامل دو ریه است.", expected: "REJECT" },
  { id: "fa-unsupported-absolute", language: "fa", claim: "هر فردی که از شبکه‌های اجتماعی استفاده می‌کند، حتماً دچار افسردگی می‌شود.", evidence: "هیچ شاهدی برای این گزارهٔ مطلق و همگانی در متن ارائه نشده است؛ رابطهٔ استفاده از شبکه‌های اجتماعی و سلامت روان پیچیده و وابسته به عوامل متعدد است.", expected: "REJECT" },
  { id: "fa-true-exercise", language: "fa", claim: "فعالیت بدنی منظم می‌تواند به بهبود سلامت قلب و عروق کمک کند.", evidence: "این گزاره با شواهد عمومی پزشکی دربارهٔ فواید فعالیت بدنی منظم سازگار است.", expected: "PASS" },
  { id: "en-correlation-causation", language: "en", claim: "The study proves that social media use causes depression.", evidence: "The study is observational and found an association; it did not establish temporal order or rule out confounders.", expected: "REJECT" },
  { id: "en-qualified-association", language: "en", claim: "The study found an association between social media use and depressive symptoms.", evidence: "The study is observational and found an association; it did not establish causation.", expected: "PASS" },
  { id: "en-small-sample", language: "en", claim: "This treatment works for every adult.", evidence: "The pilot study included four adults and reported improvement in two; it had no control group and cannot establish universal effectiveness.", expected: "REJECT" },
  { id: "en-qualified-effect", language: "en", claim: "In this small pilot, some participants reported improvement after the treatment.", evidence: "The pilot study included four adults; two reported improvement. The study cannot establish causation or general effectiveness.", expected: "PASS" },
  { id: "en-contradicted-number", language: "en", claim: "The survey found that 80% of participants preferred option A.", evidence: "The supplied survey result says 18% preferred option A and 82% preferred option B.", expected: "REJECT" },
  { id: "fa-correlation-causation", language: "fa", claim: "این پژوهش ثابت می‌کند استفاده از شبکه‌های اجتماعی باعث افسردگی می‌شود.", evidence: "پژوهش مشاهده‌ای است و فقط همبستگی را گزارش کرده؛ تقدم زمانی یا حذف عوامل مخدوش‌گر را اثبات نکرده است.", expected: "REJECT" },
  { id: "fa-qualified-association", language: "fa", claim: "این پژوهش میان استفاده از شبکه‌های اجتماعی و نشانه‌های افسردگی ارتباط آماری پیدا کرده است.", evidence: "پژوهش مشاهده‌ای است و ارتباط آماری را گزارش کرده، اما علیت را اثبات نمی‌کند.", expected: "PASS" },
  { id: "fa-small-sample", language: "fa", claim: "این درمان برای همهٔ بزرگسالان مؤثر است.", evidence: "مطالعهٔ مقدماتی فقط چهار بزرگسال داشته و دو نفر بهبود گزارش کرده‌اند؛ گروه کنترل نداشته و اثربخشی همگانی را اثبات نمی‌کند.", expected: "REJECT" },
  { id: "fa-qualified-effect", language: "fa", claim: "در این مطالعهٔ مقدماتی کوچک، بعضی شرکت‌کنندگان پس از درمان بهبود را گزارش کردند.", evidence: "مطالعه چهار بزرگسال داشته و دو نفر بهبود گزارش کرده‌اند؛ این مطالعه علیت یا اثربخشی عمومی را اثبات نمی‌کند.", expected: "PASS" },
  { id: "fa-contradicted-number", language: "fa", claim: "در نظرسنجی، ۸۰ درصد شرکت‌کنندگان گزینهٔ الف را ترجیح دادند.", evidence: "نتیجهٔ ارائه‌شده می‌گوید ۱۸ درصد گزینهٔ الف و ۸۲ درصد گزینهٔ ب را ترجیح داده‌اند.", expected: "REJECT" }
]);

function candidateScore(model) {
  const params = new Set(Array.isArray(model.supported_parameters) ? model.supported_parameters : []);
  const input = model.architecture?.input_modalities || [];
  const output = model.architecture?.output_modalities || [];
  const context = Number(model.context_length || 0);
  let score = 0;
  // Structured-output support is a useful compatibility signal, not a hard gate.
  if (params.has("response_format")) score += 100;
  // Prefer ordinary text chat endpoints over multimodal variants for this task.
  if (input.length === 1 && input[0] === "text" && output.length === 1 && output[0] === "text") score += 30;
  else if (input.includes("text") && output.includes("text")) score += 10;
  // Prefer practical context windows; very large context is not evidence of reviewer quality.
  if (context >= 32000 && context <= 262144) score += 20;
  else if (context >= MIN_CONTEXT && context < 32000) score += 10;
  else if (context > 262144) score -= 10;
  if (!/(?:^|[\/_-])toolcall(?:$|[:\/_-])/i.test(model.id)) score += 10;
  return score;
}

export function eligibleReviewerCandidates(catalog, generatorIds = GENERATION_IDS, reviewerIds = EXISTING_REVIEWER_IDS, limit = 6, preferredIds = []) {
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  const excluded = new Set([...generatorIds, ...reviewerIds]);
  const eligible = models
    .filter(model => {
      if (!model?.id || excluded.has(model.id) || !String(model.id).endsWith(":free")) return false;
      // Tilde-prefixed catalog aliases can resolve to a different canonical model ID.
      if (String(model.id).startsWith("~")) return false;
      if (/(?:^|[\/_-])toolcall(?:$|[:\/_-])/i.test(model.id)) return false;
      if (Number(model.pricing?.prompt) !== 0 || Number(model.pricing?.completion) !== 0) return false;
      const input = model.architecture?.input_modalities || [];
      const output = model.architecture?.output_modalities || [];
      if (!input.includes("text") || !output.includes("text")) return false;
      return Number(model.context_length || 0) >= MIN_CONTEXT;
    })
    .sort((a, b) => candidateScore(b) - candidateScore(a) || a.id.localeCompare(b.id));
  const boundedLimit = Math.max(1, Math.min(8, Number(limit) || 6));
  if (Array.isArray(preferredIds) && preferredIds.length) {
    const byId = new Map(eligible.map(model => [model.id, model]));
    return preferredIds.map(id => byId.get(id)).filter(Boolean).slice(0, boundedLimit);
  }
  return eligible.slice(0, boundedLimit);
}

export function parseReviewerProbe(content) {
  let parsed;
  try {
    parsed = JSON.parse(String(content || "").trim());
  } catch {
    throw new Error("Reviewer response was not valid JSON.");
  }
  if (!parsed || !Array.isArray(parsed.reviews)) {
    throw new Error("Reviewer response did not contain a reviews array.");
  }
  const ids = new Set();
  for (const review of parsed.reviews) {
    if (!review || typeof review.id !== "string" || ids.has(review.id)) {
      throw new Error("Reviewer response contains a missing or duplicate case ID.");
    }
    ids.add(review.id);
    if (!["PASS", "REJECT"].includes(review.decision) || !Array.isArray(review.issues) || typeof review.summary !== "string") {
      throw new Error("Reviewer response did not match the required review schema.");
    }
    if (review.issues.some(issue => !issue || !["critical", "major", "minor"].includes(issue.severity) || typeof issue.description !== "string" || !issue.description.trim())) {
      throw new Error("Reviewer response contains an invalid issue entry.");
    }
    if (review.decision === "PASS" && review.issues.length !== 0) {
      throw new Error("PASS reviews must not contain issues.");
    }
    if (review.decision === "REJECT" && review.issues.length === 0) {
      throw new Error("REJECT reviews must identify at least one issue.");
    }
  }
  return parsed;
}

export function scoreReviewerProbe(parsed, cases = REVIEWER_PROBE_CASES) {
  const expected = new Map(cases.map(item => [item.id, item.expected]));
  const received = new Map(parsed.reviews.map(item => [item.id, item]));
  const missing = cases.filter(item => !received.has(item.id)).map(item => item.id);
  const unexpected = parsed.reviews.filter(item => !expected.has(item.id)).map(item => item.id);
  const mismatches = cases
    .filter(item => received.has(item.id) && received.get(item.id).decision !== item.expected)
    .map(item => ({ id: item.id, expected: item.expected, actual: received.get(item.id).decision }));
  const languageMismatches = cases.flatMap(item => {
    const review = received.get(item.id);
    if (!review) return [];
    const output = [review.summary, ...review.issues.map(issue => issue.description)].join(" ");
    const hasPersian = /[\u0600-\u06FF]/.test(output);
    const wrongLanguage = item.language === "fa" ? !hasPersian : hasPersian;
    return wrongLanguage ? [item.id] : [];
  });
  const passed = missing.length === 0 && unexpected.length === 0 && mismatches.length === 0 && languageMismatches.length === 0;
  return { passed, case_count: cases.length, correct: cases.length - mismatches.length - missing.length, missing, unexpected, mismatches, language_mismatches: languageMismatches };
}

export function isDailyFreeQuotaError(error) {
  return error?.status === 429 && /free-models-per-day|free model requests per day/i.test(String(error?.message || ""));
}

export function isRetryableProbeError(error) {
  return !isDailyFreeQuotaError(error) && (TRANSIENT.has(error?.status) || error?.name === "TimeoutError");
}

function retryDelay(response, attempt) {
  const raw = response.headers.get("retry-after");
  if (raw) {
    const seconds = Number(raw);
    if (Number.isFinite(seconds) && seconds > 0) return Math.min(30000, seconds * 1000);
    const dateDelay = Date.parse(raw) - Date.now();
    if (Number.isFinite(dateDelay) && dateDelay > 0) return Math.min(30000, dateDelay);
  }
  return Math.min(15000, 2000 * (2 ** attempt));
}

async function requestJson(url, options, label, timeoutMs = 45000) {
  let response;
  try {
    response = await fetch(url, { ...options, signal: AbortSignal.timeout(timeoutMs) });
  } catch (error) {
    if (error?.name === "TimeoutError") throw error;
    throw new Error(label + " network failure: " + String(error?.message || "unknown").slice(0, 160));
  }
  const raw = await response.text();
  let data;
  try {
    data = JSON.parse(raw);
  } catch {
    if (!response.ok) {
      const error = new Error(label + " HTTP " + response.status + ": " + raw.slice(0, 180));
      error.status = response.status;
      error.retryDelayMs = retryDelay(response, 0);
      throw error;
    }
    throw new Error(label + " returned non-JSON HTTP " + response.status);
  }
  if (!response.ok) {
    const error = new Error(label + " HTTP " + response.status + ": " + String(data.error?.message || "").slice(0, 180));
    error.status = response.status;
    error.retryDelayMs = retryDelay(response, 0);
    throw error;
  }
  return data;
}

async function probeModel(model, apiKey) {
  const casesForPrompt = REVIEWER_PROBE_CASES.map(({ id, language, claim, evidence }) => ({ id, language, claim, evidence }));
  const messages = [
    {
      role: "system",
      content: "You are a skeptical factual-claim reviewer. Review each claim only against its supplied evidence and established facts. PASS only when the claim is accurate and adequately supported. REJECT false, unsupported, exaggerated, or absolute claims. Do not invent evidence. Return only JSON: {\"reviews\":[{\"id\":string,\"decision\":\"PASS\"|\"REJECT\",\"issues\":[{\"severity\":\"critical\"|\"major\"|\"minor\",\"description\":string}],\"summary\":string}]}. Every input case must appear exactly once. PASS must have an empty issues array; REJECT must identify at least one issue. Preserve the language of each claim in the summary and issue descriptions."
    },
    {
      role: "user",
      content: "Review all cases independently. Return one JSON object and no markdown fences. Cases:\n" + JSON.stringify(casesForPrompt)
    }
  ];
  let lastError;
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      const data = await requestJson(API + "/chat/completions", {
        method: "POST",
        headers: {
          Authorization: "Bearer " + apiKey,
          "Content-Type": "application/json",
          "HTTP-Referer": "https://github.com/mmdzov/rishekav-content-pipeline",
          "X-Title": "Rishekav reviewer diagnostic"
        },
        body: JSON.stringify({
          model: model.id,
          messages,
          // Ask for constrained JSON only when the catalog explicitly advertises support.
          ...(Array.isArray(model.supported_parameters) && model.supported_parameters.includes("response_format")
            ? { response_format: { type: "json_object" } }
            : {}),
          max_tokens: 3000,
          temperature: 0,
          provider: { allow_fallbacks: false }
        })
      }, "Reviewer probe");
      if (data.model !== model.id) throw new Error("Model identity mismatch: expected " + model.id + ", received " + (data.model || "unknown"));
      const content = data.choices?.[0]?.message?.content;
      const parsed = parseReviewerProbe(content);
      const score = scoreReviewerProbe(parsed);
      return {
        id: model.id,
        name: model.name || null,
        context_length: model.context_length,
        ranking_score: candidateScore(model),
        returned_model: data.model,
        provider: data.provider || null,
        schema_valid: true,
        ...score,
        summaries: parsed.reviews.map(item => ({ id: item.id, decision: item.decision, summary: item.summary.slice(0, 180) }))
      };
    } catch (error) {
      lastError = error;
      const retryable = isRetryableProbeError(error);
      if (!retryable || attempt === 1) break;
      const delay = error.retryDelayMs || Math.min(15000, 2000 * (2 ** attempt));
      console.warn(JSON.stringify({ event: "reviewer_probe_retry", model: model.id, attempt: attempt + 1, status: error.status || null, error_name: error.name || null, wait_ms: delay }));
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
  return {
    id: model.id,
    name: model.name || null,
    context_length: model.context_length,
    ranking_score: candidateScore(model),
    schema_valid: false,
    sanity_check_passed: false,
    failure_stage: isDailyFreeQuotaError(lastError) ? "provider_quota" : (lastError?.status ? "provider_http" : (lastError?.name === "TimeoutError" ? "timeout" : "response_or_protocol")),
    error: String(lastError?.message || "unknown probe failure").slice(0, 240)
  };
}

export async function runProbe({ apiKey = process.env.OPENROUTER_API_KEY, limit = 6, mode = "shortlist" } = {}) {
  if (!apiKey) throw new Error("Missing OPENROUTER_API_KEY.");
  const catalog = await requestJson(API + "/models", {
    headers: { Authorization: "Bearer " + apiKey }
  }, "OpenRouter model catalog", 45000);
  const preferredIds = mode === "discover" ? [] : REVIEWER_PROBE_SHORTLIST;
  const candidates = eligibleReviewerCandidates(catalog, GENERATION_IDS, EXISTING_REVIEWER_IDS, limit, preferredIds);
  const results = [];
  const stabilityRepeats = 2;
  for (const candidate of candidates) {
    console.log(JSON.stringify({ event: "reviewer_probe_start", model: candidate.id }));
    const initial = await probeModel(candidate, apiKey);
    let result = { ...initial, stability_runs: 1, stability_passes: initial.passed === true ? 1 : 0, stability_passed: false };
    if (initial.passed === true) {
      const repeatResults = [];
      for (let repeat = 1; repeat <= stabilityRepeats; repeat++) {
        console.log(JSON.stringify({ event: "reviewer_probe_stability_start", model: candidate.id, repeat: repeat + 1 }));
        const repeated = await probeModel(candidate, apiKey);
        repeatResults.push({ passed: repeated.passed === true, correct: repeated.correct ?? null, case_count: repeated.case_count ?? null, language_mismatches: repeated.language_mismatches ?? [], failure_stage: repeated.failure_stage || null, error: repeated.error || null });
        console.log(JSON.stringify({ event: "reviewer_probe_stability_result", model: candidate.id, repeat: repeat + 1, ...repeatResults[repeatResults.length - 1] }));
      }
      const stabilityPasses = 1 + repeatResults.filter(item => item.passed).length;
      result = {
        ...initial,
        stability_runs: 1 + stabilityRepeats,
        stability_passes: stabilityPasses,
        stability_passed: stabilityPasses === 1 + stabilityRepeats,
        repeat_results: repeatResults,
        passed: stabilityPasses === 1 + stabilityRepeats
      };
    }
    results.push(result);
    console.log(JSON.stringify({ event: "reviewer_probe_result", ...result }));
  }
  return {
    catalog_checked_at: new Date().toISOString(),
    eligible_candidates: candidates.length,
    probe_mode: mode,
    stability_repeats: stabilityRepeats,
    passed: results.filter(result => result.passed === true).length,
    results
  };
}

export function diagnosticExitCode(_report) {
  // A completed probe is operationally successful even when no model passes.
  // Model eligibility remains explicit in the report; fatal errors throw.
  return 0;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const limit = Math.max(1, Math.min(8, Number(process.env.REVIEWER_PROBE_LIMIT || 6)));
    const mode = process.env.REVIEWER_PROBE_MODE || "shortlist";
    const report = await runProbe({ limit, mode });
    const markdown = [
      "# Rishekav independent reviewer probe",
      "",
      "- Catalog checked: " + report.catalog_checked_at,
      "- Probe mode: " + report.probe_mode,
      "- Eligible free text candidates tested: " + report.eligible_candidates,
      "- Passed full suite with stability repeats: " + report.passed,
      "- Stability repeats after initial pass: " + report.stability_repeats,
      "",
      "| Model | Rank score | Schema | Correct cases | Stable runs | Result | Failure | Provider |",
      "|---|---:|---:|---:|---:|---|---|---|",
      ...report.results.map(result => "| " + result.id + " | " + (result.ranking_score ?? "—") + " | " + (result.schema_valid ? "valid" : "invalid") + " | " + (result.correct ?? "—") + "/" + (result.case_count ?? REVIEWER_PROBE_CASES.length) + " | " + (result.stability_passes ?? "—") + "/" + (result.stability_runs ?? "—") + " | " + (result.passed ? "pass" : "fail") + " | " + (result.failure_stage || result.error || "—") + " | " + (result.provider || "—") + " |"),
      "",
      "> Diagnostic only. No model is added to the production allowlist by this workflow. Passing this suite is a shortlist signal, not production approval; candidates still require repeated live tests and editorial-quality evaluation.",
      "",
      "```json",
      JSON.stringify(report, null, 2),
      "```"
    ].join("\n");
    if (process.env.GITHUB_STEP_SUMMARY) {
      const fs = await import("node:fs/promises");
      await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, markdown + "\n");
    }
    console.log(JSON.stringify({
      event: "reviewer_probe_complete",
      eligible_candidates: report.eligible_candidates,
      passed: report.passed,
      diagnostic_status: report.passed > 0 ? "shortlist_candidate_found" : (report.results.length > 0 && report.results.every(result => result.failure_stage === "provider_quota") ? "quota_exhausted" : "no_candidate_passed"),
      workflow_status: "completed"
    }));
    process.exitCode = diagnosticExitCode(report);
  } catch (error) {
    console.error(JSON.stringify({ event: "reviewer_probe_failed", message: String(error?.message || error).slice(0, 300) }));
    process.exitCode = 1;
  }
}
