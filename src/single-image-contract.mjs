import { findUnexpectedScripts } from "./content-guards.mjs";
const visualTypes = new Set(["statement", "quote", "metric"]);

function isPlainObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function text(value, { min = 0, max = 1200, optional = false } = {}) {
  if (value === undefined && optional) return true;
  return typeof value === "string" && value.trim().length >= min && value.length <= max;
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

    const visual = image.visual ?? { type: "statement" };
    if (!isPlainObject(visual) || !visualTypes.has(visual.type)) {
      fail("Unsupported single-image visual type");
    } else if (visual.type === "quote") {
      if (!text(visual.quote, { min: 12, max: 360 })) fail("Quote visual requires quote text (12–360 characters)");
      if (!text(visual.attribution, { max: 100, optional: true })) fail("Invalid quote attribution");
    } else if (visual.type === "metric") {
      if (!text(visual.value, { min: 1, max: 40 })) fail("Metric visual requires a value");
      if (!text(visual.label, { min: 2, max: 100 })) fail("Metric visual requires a label");
      if (!text(visual.context, { max: 160, optional: true })) fail("Invalid metric context");
    } else {
      if (!text(visual.kicker, { max: 80, optional: true })) fail("Invalid statement kicker");
      if (!text(visual.emphasis, { max: 120, optional: true })) fail("Invalid statement emphasis");
    }
  }

  const languageIssues = findUnexpectedScripts(post);
  if (languageIssues.length) fail("Unexpected foreign scripts in single-image reader-facing text: " + JSON.stringify(languageIssues));

  if (errors.length) throw new Error("Single-image payload contract failed: " + errors.join("; "));
  return post;
}

export function singleImageVisualType(post) {
  return post?.image?.visual?.type ?? "statement";
}
