const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);
const PATCHABLE_TEXT_FIELDS = new Set(["title", "body", "eyebrow", "caption", "research_summary"]);

function parseTargetPath(path) {
  if (typeof path !== "string" || !path.trim()) throw new Error("Patch target must be a non-empty path.");
  if (!/^[A-Za-z][A-Za-z0-9_]*(?:\\[\\d+\\]|\\.[A-Za-z][A-Za-z0-9_]*)*$/.test(path)) {
    throw new Error("Patch target contains an unsupported path segment.");
  }
  const parts = [];
  const tokens = /[A-Za-z][A-Za-z0-9_]*|\\[(\\d+)\\]/g;
  for (const match of path.matchAll(tokens)) {
    const key = match[1] === undefined ? match[0] : Number(match[1]);
    if (typeof key === "string" && FORBIDDEN_KEYS.has(key)) throw new Error("Patch target contains a forbidden property.");
    parts.push(key);
  }
  if (!parts.length || typeof parts[parts.length - 1] !== "string") throw new Error("Patch target must identify an object property.");
  return parts;
}

function resolveParent(root, parts) {
  let current = root;
  for (const part of parts.slice(0, -1)) {
    if (current === null || typeof current !== "object" || !Object.hasOwn(current, part)) {
      throw new Error("Patch target does not exist in the source post.");
    }
    current = current[part];
  }
  const key = parts[parts.length - 1];
  if (current === null || typeof current !== "object" || !Object.hasOwn(current, key)) {
    throw new Error("Patch target does not exist in the source post.");
  }
  return { parent: current, key };
}

/** Apply explicitly authorized existing reader-facing text replacements to a clone. */
export function applyBoundedContentPatch(post, patches, authorizedTargets) {
  if (!post || typeof post !== "object" || Array.isArray(post)) throw new Error("Patch source must be a post object.");
  if (!Array.isArray(patches) || patches.length === 0) throw new Error("Patch must contain at least one replacement.");
  if (!Array.isArray(authorizedTargets) || authorizedTargets.length === 0) throw new Error("Patch has no authorized targets.");
  const allowed = new Set(authorizedTargets);
  if (allowed.size !== authorizedTargets.length || [...allowed].some(path => typeof path !== "string")) {
    throw new Error("Authorized patch targets must be unique strings.");
  }
  const seen = new Set();
  const normalized = patches.map(item => {
    if (!item || typeof item !== "object" || Array.isArray(item)) throw new Error("Each patch must be an object.");
    const { target, value } = item;
    if (typeof target !== "string" || !allowed.has(target)) throw new Error("Patch attempted an unauthorized target: " + String(target));
    if (seen.has(target)) throw new Error("Patch contains a duplicate target: " + target);
    if (typeof value !== "string" || !value.trim()) throw new Error("Patch replacement must be a non-empty string: " + target);
    seen.add(target);
    const parts = parseTargetPath(target);
    if (!PATCHABLE_TEXT_FIELDS.has(parts[parts.length - 1])) throw new Error("Patch target is not an approved reader-facing text field: " + target);
    return { target, value, parts };
  });
  const next = structuredClone(post);
  for (const patch of normalized) {
    const { parent, key } = resolveParent(next, patch.parts);
    if (typeof parent[key] !== "string") throw new Error("Patch may replace only existing text fields: " + patch.target);
    parent[key] = patch.value;
  }
  return next;
}

/**
 * Build a narrative repair packet. It preserves the full ordered slide sequence
 * and includes research mappings so a local edit can be checked against its evidence.
 */
export function buildSlideRepairContext(post, targetSlideIndex) {
  if (!post || typeof post !== "object" || !Array.isArray(post.slides)) throw new Error("Slide repair context requires a post with slides.");
  if (!Number.isInteger(targetSlideIndex) || targetSlideIndex < 0 || targetSlideIndex >= post.slides.length) {
    throw new Error("Target slide index is outside the post.");
  }
  const slideSummary = post.slides.map((slide, index) => ({
    index,
    role: index === 0 ? "cover" : index === post.slides.length - 1 ? "conclusion" : "development",
    title: slide?.title ?? "",
    body: slide?.body ?? ""
  }));
  return {
    thesis: post.thesis ?? post.title,
    postTitle: post.title,
    caption: post.caption ?? "",
    targetSlideIndex,
    targetSlide: structuredClone(slideSummary[targetSlideIndex]),
    previousSlide: targetSlideIndex > 0 ? structuredClone(slideSummary[targetSlideIndex - 1]) : null,
    nextSlide: targetSlideIndex + 1 < slideSummary.length ? structuredClone(slideSummary[targetSlideIndex + 1]) : null,
    fullSequence: slideSummary,
    research: structuredClone(post.research ?? {})
  };
}
