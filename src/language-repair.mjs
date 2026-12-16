export const LANGUAGE_REPAIR_MAX_TOKENS = 2500;\n\nconst BASE_INSTRUCTION = "You are a professional Persian copy editor. Rewrite ONLY the supplied contaminated text fields into fluent, idiomatic Persian. Return ONLY valid JSON with a top-level replacements array. Each replacement must contain exactly id and text. Use the supplied IDs F1, F2, etc. exactly; never return paths. Include exactly one replacement for the supplied field, preserve its intended meaning, keep the replacement concise (no more than 600 Persian characters), and remove every Cyrillic, Hebrew, Hindi, Korean, Japanese, Chinese or other foreign-script character. Do not return the whole post, add fields, explain, quote, transliterate, or preserve contaminated fragments. Established English technical terms may remain only when necessary.";
const RETRY_INSTRUCTION = " This is the single bounded retry: prioritize complete clean Persian replacements, use every supplied ID exactly once, and return no additional keys.";

export function buildLanguageRepairMessages(fields, { retry = false } = {}) {
  if (!Array.isArray(fields) || fields.length === 0) throw new Error("Language repair requires at least one target field.");
  const normalized = fields.map((field, index) => {
    if (!field || typeof field.text !== "string" || !field.text.trim()) throw new Error("Language repair target " + index + " has no text.");
    return { id: "F" + (index + 1), text: field.text };
  });
  return [
    { role: "system", content: BASE_INSTRUCTION + (retry ? RETRY_INSTRUCTION : "") },
    { role: "user", content: JSON.stringify({ fields: normalized }) }
  ];
}
