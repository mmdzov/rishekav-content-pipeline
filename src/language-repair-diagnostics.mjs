import { parseJson } from "./content-guards.mjs";

export function summarizeLanguageRepairResponse(content) {
  const summary = {
    content_type: typeof content,
    content_length: typeof content === "string" ? content.length : null,
    json_parseable: false,
    top_level_type: null,
    top_level_keys: [],
    replacements_type: "missing",
    replacement_count: null,
    first_replacement_keys: []
  };
  if (typeof content !== "string") return summary;
  try {
    const parsed = parseJson(content);
    summary.json_parseable = true;
    summary.top_level_type = Array.isArray(parsed) ? "array" : parsed === null ? "null" : typeof parsed;
    if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
      summary.top_level_keys = Object.keys(parsed).slice(0, 12);
      const replacements = parsed.replacements;
      summary.replacements_type = replacements === undefined ? "missing" : Array.isArray(replacements) ? "array" : replacements === null ? "null" : typeof replacements;
      summary.replacement_count = Array.isArray(replacements) ? replacements.length : null;
      const first = Array.isArray(replacements) ? replacements[0] : null;
      if (first && typeof first === "object" && !Array.isArray(first)) {
        summary.first_replacement_keys = Object.keys(first).slice(0, 8);
      }
    }
  } catch {
    summary.json_parseable = false;
  }
  return summary;
}
