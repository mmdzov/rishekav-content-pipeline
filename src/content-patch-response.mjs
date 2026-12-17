const TARGET = /^slides\[(\d+)\]\.(title|body|eyebrow)$/;

/**
 * Parse a deliberately narrow Patch response. The model may return only one
 * replacement for every authorized target; it cannot add/remove targets or
 * return a rewritten post. No prose/fenced JSON recovery is attempted.
 */
export function parseContentPatchResponse(raw, authorizedTargets) {
  if (typeof raw !== "string" || !raw.trim()) throw new Error("Patch response is empty.");
  if (!Array.isArray(authorizedTargets) || authorizedTargets.length === 0 ||
      authorizedTargets.some(path => typeof path !== "string" || !TARGET.test(path)) ||
      new Set(authorizedTargets).size !== authorizedTargets.length) {
    throw new Error("Authorized Patch targets are invalid.");
  }
  let parsed;
  try { parsed = JSON.parse(raw); }
  catch { throw new Error("Patch response is not strict JSON."); }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
      Object.keys(parsed).length !== 1 || !Array.isArray(parsed.patches)) {
    throw new Error("Patch response must contain only a patches array.");
  }
  if (parsed.patches.length !== authorizedTargets.length) {
    throw new Error("Patch response must replace every authorized target exactly once.");
  }
  const seen = new Set();
  const patches = parsed.patches.map((item, index) => {
    if (!item || typeof item !== "object" || Array.isArray(item) ||
        Object.keys(item).length !== 2 || !Object.hasOwn(item, "target") || !Object.hasOwn(item, "value")) {
      throw new Error("Patch item " + index + " must contain only target and value.");
    }
    if (typeof item.target !== "string" || !authorizedTargets.includes(item.target) || !TARGET.test(item.target)) {
      throw new Error("Patch item " + index + " targets an unauthorized field.");
    }
    if (seen.has(item.target)) throw new Error("Patch response contains a duplicate target.");
    if (typeof item.value !== "string" || !item.value.trim()) throw new Error("Patch item " + index + " has an empty replacement.");
    seen.add(item.target);
    return { target: item.target, value: item.value };
  });
  if (seen.size !== authorizedTargets.length) throw new Error("Patch response omitted an authorized target.");
  return patches;
}
