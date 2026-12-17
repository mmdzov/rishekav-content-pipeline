const FORBIDDEN_KEYS = new Set(["__proto__", "prototype", "constructor"]);

function parsePath(path) {
  if (typeof path !== "string" || !path.trim()) throw new TypeError("Patch target path must be a non-empty string.");
  const parts = [];
  const pattern = /(?:^|\.)([A-Za-z_$][\w$]*)|\[(\d+)\]/g;
  let match, end = 0;
  while ((match = pattern.exec(path))) {
    if (match.index !== end) throw new Error("Invalid patch target path: " + path);
    const key = match[1] ?? Number(match[2]);
    if (typeof key === "string" && FORBIDDEN_KEYS.has(key)) throw new Error("Unsafe patch target path.");
    parts.push(key);
    end = pattern.lastIndex;
  }
  if (!parts.length || end !== path.length) throw new Error("Invalid patch target path: " + path);
  return parts;
}

function readTarget(root, parts, path) {
  let value = root;
  for (const part of parts) {
    if (value === null || typeof value !== "object" || !Object.hasOwn(value, part)) {
      throw new Error("Patch target does not exist: " + path);
    }
    value = value[part];
  }
  return value;
}

function sameValueType(before, after) {
  if (before === null) return after === null;
  if (Array.isArray(before)) return Array.isArray(after);
  if (typeof before === "object") return after !== null && typeof after === "object" && !Array.isArray(after);
  return typeof before === typeof after;
}

/**
 * Builds a compact semantic context for a localized slide patch.
 * The entire ordered slide outline is retained so the model can see the argument arc;
 * the target and its neighbors carry full copy. Research mappings remain available.
 */
export function buildContextualPatchContext(post, targetPath) {
  if (!post || typeof post !== "object" || !Array.isArray(post.slides)) throw new TypeError("Patch context requires a post with slides.");
  const match = /^slides\[(\d+)\]\.(title|body|eyebrow)$/.exec(targetPath);
  if (!match) throw new Error("Contextual slide patch target must identify a slide text field.");
  const index = Number(match[1]);
  if (!Number.isInteger(index) || index < 0 || index >= post.slides.length) throw new Error("Contextual patch slide index is out of range.");
  const targetSlide = post.slides[index];
  const compactSlide = (slide, i, full) => ({
    index: i,
    role: i === 0 ? "cover" : "content",
    title: slide?.title ?? "",
    body: full ? slide?.body ?? "" : undefined,
    eyebrow: full ? slide?.eyebrow ?? "" : undefined
  });
  return {
    task: "Return a patch for the single authorized target only. Preserve the thesis, argument progression, neighboring transitions, factual meaning, and source mappings. Do not rewrite other slides.",
    thesis: post.title,
    caption: post.caption,
    ordered_argument: post.slides.map((slide, i) => compactSlide(slide, i, i === index)),
    target: { path: targetPath, current_value: readTarget(post, parsePath(targetPath), targetPath), slide: compactSlide(targetSlide, index, true) },
    neighbors: {
      previous: index > 0 ? compactSlide(post.slides[index - 1], index - 1, true) : null,
      next: index + 1 < post.slides.length ? compactSlide(post.slides[index + 1], index + 1, true) : null
    },
    research: {
      claims: post.research?.claims ?? [],
      sources: post.research?.sources ?? [],
      counterpoints: post.research?.counterpoints ?? [],
      limitations: post.research?.limitations ?? []
    }
  };
}

/**
 * Applies a typed, allowlisted patch to a structured clone.
 * The input post is never mutated; every non-target path remains byte-for-byte
 * equivalent under JSON serialization.
 */
export function applyBoundedPatch(post, patch, allowedPaths) {
  if (!post || typeof post !== "object" || Array.isArray(post)) throw new TypeError("Patch target must be an object.");
  if (!Array.isArray(allowedPaths) || allowedPaths.length === 0) throw new Error("Patch requires an explicit non-empty allowlist.");
  if (!Array.isArray(patch) || patch.length === 0) throw new Error("Patch must contain at least one operation.");
  const allowed = new Set(allowedPaths);
  if (allowed.size !== allowedPaths.length) throw new Error("Patch allowlist contains duplicate paths.");
  const seen = new Set();
  const prepared = patch.map((operation) => {
    if (!operation || typeof operation.path !== "string" || !allowed.has(operation.path)) {
      throw new Error("Patch attempted to modify an unauthorized path: " + String(operation?.path ?? "missing"));
    }
    if (seen.has(operation.path)) throw new Error("Patch contains a duplicate target: " + operation.path);
    seen.add(operation.path);
    const parts = parsePath(operation.path);
    const before = readTarget(post, parts, operation.path);
    if (!Object.hasOwn(operation, "value") || !sameValueType(before, operation.value)) {
      throw new Error("Patch value type does not match target: " + operation.path);
    }
    return { path: operation.path, parts, value: operation.value };
  });
  const result = structuredClone(post);
  for (const operation of prepared) {
    let parent = result;
    for (const part of operation.parts.slice(0, -1)) parent = parent[part];
    parent[operation.parts.at(-1)] = structuredClone(operation.value);
  }
  return result;
}
