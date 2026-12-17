import { findUnexpectedScripts } from "./content-guards.mjs";
const visualTypes = new Set(["statement", "quote", "metric", "comparison", "timeline", "flow", "cause_effect"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, { min = 0, max = 1200, optional = false } = {}) {
  if (value === undefined && optional) return true;
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
}

function validateVisual(visual, fail) {
  if (!isPlainObject(visual) || !visualTypes.has(visual.type)) {
    fail("Unsupported single-image visual type");
    return;
  }
  if (visual.type === "quote") {
    if (!text(visual.quote, { min: 12, max: 360 })) fail("Quote visual requires quote text (12–360 characters)");
    if (!text(visual.attribution, { max: 100, optional: true })) fail("Invalid quote attribution");
    return;
  }
  if (visual.type === "metric") {
    if (!text(visual.value, { min: 1, max: 40 })) fail("Metric visual requires a value");
    if (!text(visual.label, { min: 2, max: 100 })) fail("Metric visual requires a label");
    if (!text(visual.context, { max: 160, optional: true })) fail("Invalid metric context");
    return;
  }
  if (visual.type === "statement") {
    if (!text(visual.kicker, { max: 80, optional: true })) fail("Invalid statement kicker");
    if (!text(visual.emphasis, { max: 120, optional: true })) fail("Invalid statement emphasis");
    return;
  }
  if (visual.type === "comparison") {
    for (const side of ["left", "right"]) {
      const value = visual[side];
      if (!isPlainObject(value)) {
        fail("Comparison visual requires left and right objects");
        continue;
      }
      if (!text(value.label, { min: 2, max: 60 })) fail("Comparison " + side + ".label must contain 2–60 characters");
      if (!text(value.detail, { min: 8, max: 180 })) fail("Comparison " + side + ".detail must contain 8–180 characters");
    }
    if (!text(visual.takeaway, { min: 10, max: 180 })) fail("Comparison visual requires a clear takeaway");
    return;
  }
  if (visual.type === "timeline" || visual.type === "flow") {
    const minItems = 2, maxItems = 4;
    if (!Array.isArray(visual.items) || visual.items.length < minItems || visual.items.length > maxItems) {
      fail(visual.type + " visual requires 2–4 steps");
    } else {
      for (const [index, item] of visual.items.entries()) {
        if (!isPlainObject(item)) {
          fail(visual.type + " step " + (index + 1) + " must be an object");
          continue;
        }
        if (!text(item.title, { min: 2, max: 60 })) fail(visual.type + " step " + (index + 1) + " requires a short title");
        if (!text(item.detail, { min: 6, max: 140 })) fail(visual.type + " step " + (index + 1) + " requires a clear detail");
      }
    }
    const resultKey = visual.type === "timeline" ? "result" : "outcome";
    if (!text(visual[resultKey], { min: 10, max: 180, optional: true })) fail(visual.type + " " + resultKey + " must contain 10–180 characters");
    return;
  }
  if (visual.type === "cause_effect") {
    for (const part of ["cause", "effect"]) {
      const value = visual[part];
      if (!isPlainObject(value)) {
        fail("Cause-effect visual requires cause and effect objects");
        continue;
      }
      if (!text(value.title, { min: 2, max: 60 })) fail("Cause-effect " + part + ".title must contain 2–60 characters");
      if (!text(value.detail, { min: 8, max: 180 })) fail("Cause-effect " + part + ".detail must contain 8–180 characters");
    }
    if (!text(visual.mechanism, { min: 10, max: 180 })) fail("Cause-effect visual requires a clear mechanism");
  }
}

export function validateSingleImagePayload(post) {
  const errors = [];
  const fail = (message) => errors.push(message);

  if (!isPlainObject(post)) throw new Error("Single-image payload must be an object.");
  if (!text(post.postId, { min: 1, max: 100 })) fail("Missing or invalid postId");
  if (post.format !== "single_image") fail('format must be "single_image"');
  if (!text(post.title, { min: 8, max: 180 })) fail("Invalid title");
  if (!text(post.caption, { min: 30, max: 2200 })) fail("Caption must contain 30–2200 characters");

  const image = post.image;
  if (!isPlainObject(image)) fail("Missing image object");
  else {
    if (!text(image.headline, { min: 8, max: 180 })) fail("Image headline must contain 8–180 characters");
    if (!text(image.eyebrow, { max: 80, optional: true })) fail("Invalid image eyebrow");
    if (!text(image.body, { max: 420, optional: true })) fail("Invalid image body");
    if (!text(image.altText, { min: 8, max: 1000 })) fail("Image altText must contain 8–1000 characters");

    const brief = image.designBrief;
    if (!isPlainObject(brief)) {
      fail("Missing independent single-image designBrief");
    } else {
      if (brief.independent !== true) fail("Single-image designBrief must explicitly declare independent=true");
      if (!text(brief.concept, { min: 12, max: 240 })) fail("designBrief.concept must contain 12–240 characters");
      if (!text(brief.takeaway, { min: 12, max: 240 })) fail("designBrief.takeaway must contain 12–240 characters");
      if (!text(brief.visualMechanism, { min: 12, max: 360 })) fail("designBrief.visualMechanism must contain 12–360 characters");
      if (!text(brief.layout, { min: 12, max: 360 })) fail("designBrief.layout must contain 12–360 characters");
      if (!text(brief.essentialText, { min: 4, max: 240 })) fail("designBrief.essentialText must contain 4–240 characters");
    }

    if (!isPlainObject(image.visual)) fail("Single-image payload requires an explicit visual object");
    else validateVisual(image.visual, fail);
  }

  const languageIssues = findUnexpectedScripts(post);
  if (languageIssues.length) fail("Unexpected foreign scripts in single-image reader-facing text: " + JSON.stringify(languageIssues));

  if (errors.length) throw new Error("Single-image payload contract failed: " + errors.join("; "));
  return post;
}

export function singleImageVisualType(post) {
  return post?.image?.visual?.type ?? "statement";
}
