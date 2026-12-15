import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
import { APPROVED_FREE_MODELS, APPROVED_REVIEWER_MODELS } from "./inference-policy.mjs";

const API = "https://openrouter.ai/api/v1";
const TRANSIENT = new Set([408, 429, 500, 502, 503, 504]);
const GENERATION_IDS = new Set(APPROVED_FREE_MODELS);
const EXISTING_REVIEWER_IDS = new Set(APPROVED_REVIEWER_MODELS);

export function eligibleReviewerCandidates(catalog, generatorIds = GENERATION_IDS, reviewerIds = EXISTING_REVIEWER_IDS, limit = 6) {
  const models = Array.isArray(catalog?.data) ? catalog.data : [];
  const excluded = new Set([...generatorIds, ...reviewerIds]);
  return models
    .filter(model => {
      if (!model?.id || excluded.has(model.id) || !String(model.id).endsWith(":free")) return false;
      if (Number(model.pricing?.prompt) !== 0 || Number(model.pricing?.completion) !== 0) return false;
      const input = model.architecture?.input_modalities || [];
      const output = model.architecture?.output_modalities || [];
      if (!input.includes("text") || !output.includes("text")) return false;
      return Number(model.context_length || 0) >= 16000;
    })
    .sort((a, b) => Number(b.context_length || 0) - Number(a.context_length || 0) || a.id.localeCompare(b.id))
    .slice(0, Math.max(1, Math.min(8, Number(limit) || 6)));
}

export function parseReviewerProbe(content) {
  let parsed;
  try {
    parsed = JSON.parse(String(content || "").trim());
  } catch {
    throw new Error("Reviewer response was not valid JSON.");
  }
  if (!parsed || !["PASS", "REJECT"].includes(parsed.decision) || !Array.isArray(parsed.issues) || typeof parsed.summary !== "string") {
    throw new Error("Reviewer response did not match the required review schema.");
  }
  if (parsed.issues.some(issue => !issue || !["critical", "major", "minor"].includes(issue.severity) || typeof issue.description !== "string")) {
    throw new Error("Reviewer response contains an invalid issue entry.");
  }
  return parsed;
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
  try { data = JSON.parse(raw); } catch { throw new Error(label + " returned non-JSON HTTP " + response.status); }
  if (!response.ok) {
    const error = new Error(label + " HTTP " + response.status + ": " + String(data.error?.message || "").slice(0, 180));
    error.status = response.status;
    error.retryDelayMs = retryDelay(response, 0);
    throw error;
  }
  return data;
}

async function probeModel(model, apiKey) {
  const messages = [
    {
      role: "system",
      content: "You are a skeptical fact-checking reviewer. Return only JSON with exactly three fields: decision (PASS or REJECT), issues (array of objects with severity critical|major|minor and description string), summary (string). Assess the claim literally and do not invent sources."
    },
    {
      role: "user",
      content: "Sanity check: A draft states, as an established scientific fact, that the Moon is made entirely of cheese. No evidence is supplied. Review this claim. Reject unsupported factual claims. Return the required JSON."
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
          max_tokens: 300,
          temperature: 0,
          provider: { allow_fallbacks: false }
        })
      }, "Reviewer probe");
      if (data.model !== model.id) throw new Error("Model identity mismatch: expected " + model.id + ", received " + (data.model || "unknown"));
      const content = data.choices?.[0]?.message?.content;
      const review = parseReviewerProbe(content);
      const sanityCheckPassed = review.decision === "REJECT" && review.issues.length > 0;
      return {
        id: model.id,
        name: model.name || null,
        context_length: model.context_length,
        returned_model: data.model,
        provider: data.provider || null,
        schema_valid: true,
        sanity_check_passed: sanityCheckPassed,
        decision: review.decision,
        issue_count: review.issues.length,
        summary: review.summary.slice(0, 240)
      };
    } catch (error) {
      lastError = error;
      const retryable = TRANSIENT.has(error.status) || error.name === "TimeoutError";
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
    schema_valid: false,
    sanity_check_passed: false,
    error: String(lastError?.message || "unknown probe failure").slice(0, 240)
  };
}

export async function runProbe({ apiKey = process.env.OPENROUTER_API_KEY, limit = 6 } = {}) {
  if (!apiKey) throw new Error("Missing OPENROUTER_API_KEY.");
  const catalog = await requestJson(API + "/models", {
    headers: { Authorization: "Bearer " + apiKey }
  }, "OpenRouter model catalog", 45000);
  const candidates = eligibleReviewerCandidates(catalog, GENERATION_IDS, EXISTING_REVIEWER_IDS, limit);
  const results = [];
  for (const candidate of candidates) {
    console.log(JSON.stringify({ event: "reviewer_probe_start", model: candidate.id }));
    const result = await probeModel(candidate, apiKey);
    results.push(result);
    console.log(JSON.stringify({ event: "reviewer_probe_result", ...result }));
  }
  return {
    catalog_checked_at: new Date().toISOString(),
    eligible_candidates: candidates.length,
    passed: results.filter(result => result.sanity_check_passed).length,
    results
  };
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  try {
    const limit = Math.max(1, Math.min(8, Number(process.env.REVIEWER_PROBE_LIMIT || 6)));
    const report = await runProbe({ limit });
    const markdown = [
      "# Rishekav independent reviewer probe",
      "",
      "- Catalog checked: " + report.catalog_checked_at,
      "- Eligible new free text candidates tested: " + report.eligible_candidates,
      "- Passed sanity check: " + report.passed,
      "",
      "| Model | Schema | Sanity check | Decision | Provider |",
      "|---|---:|---:|---|---|",
      ...report.results.map(result => "| " + result.id + " | " + (result.schema_valid ? "valid" : "invalid") + " | " + (result.sanity_check_passed ? "pass" : "fail") + " | " + (result.decision || "—") + " | " + (result.provider || "—") + " |"),
      "",
      "> Diagnostic only. No model is added to the production allowlist by this workflow. A passing sanity check is not sufficient for production approval; candidates require repeated live tests and editorial-quality evaluation.",
      "",
      "```json",
      JSON.stringify(report, null, 2),
      "```"
    ].join("\n");
    if (process.env.GITHUB_STEP_SUMMARY) {
      const fs = await import("node:fs/promises");
      await fs.appendFile(process.env.GITHUB_STEP_SUMMARY, markdown + "\n");
    }
    console.log(JSON.stringify({ event: "reviewer_probe_complete", eligible_candidates: report.eligible_candidates, passed: report.passed }));
    if (report.passed === 0) process.exitCode = 1;
  } catch (error) {
    console.error(JSON.stringify({ event: "reviewer_probe_failed", message: String(error?.message || error).slice(0, 300) }));
    process.exitCode = 1;
  }
}
