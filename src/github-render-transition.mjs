import { isDeepStrictEqual } from "node:util";

export function validateGitHubRenderTransition({ record, payload, qa, render, renderedAt = new Date().toISOString() }) {
  if (!record || typeof record !== "object") throw new Error("GitHub content record is required.");
  if (record.editorialStatus !== "در حال تولید") {
    throw new Error('Render transition requires editorialStatus "در حال تولید"; found ' + (record.editorialStatus || "missing") + ".");
  }
  if (record.publicationStatus !== "آماده") {
    throw new Error('Render transition requires publicationStatus "آماده"; found ' + (record.publicationStatus || "missing") + ".");
  }
  if (!payload || typeof payload !== "object") throw new Error("Validated renderer payload is required.");
  if (record.rendererPayload && !isDeepStrictEqual(record.rendererPayload, payload)) {
    throw new Error("Rendered payload does not exactly match the canonical GitHub rendererPayload.");
  }
  if (payload.postId !== render?.postId) throw new Error("Render report postId does not match the canonical payload.");
  if (record.format === "تک‌تصویری") {
    if (payload.format !== "single_image") throw new Error("Single-image record has a non-single-image payload.");
    if (qa?.passed !== true || qa.format !== "single_image" || qa.imageCount !== 1) {
      throw new Error("Cannot mark ready: single-image JPEG QA report is missing, failed, or invalid.");
    }
    if (render.format !== "single_image" || render.file !== "image.jpg" || render.width !== 1080 || render.height !== 1350) {
      throw new Error("Cannot mark ready: single-image render report does not match the expected payload and canvas.");
    }
  } else if (record.format === "اسلایدی") {
    if (payload.format === "single_image") throw new Error("Carousel record has a single-image payload.");
    if (qa?.passed !== true || qa.slideCount !== payload.slides?.length) {
      throw new Error("Cannot mark ready: carousel JPEG QA report is missing, failed, or does not match slide count.");
    }
    if (render.slideCount !== payload.slides?.length || render.width !== 1080 || render.height !== 1350) {
      throw new Error("Cannot mark ready: carousel render report does not match payload or expected canvas.");
    }
  } else {
    throw new Error("Unsupported GitHub record format: " + (record.format || "missing") + ".");
  }
  if (!Number.isFinite(Date.parse(renderedAt))) throw new Error("renderedAt must be a valid timestamp.");
  const notes = [record.notes, "GitHub render and JPEG QA passed at " + renderedAt + "."].filter(Boolean).join(" ");
  return {
    editorialStatus: "آماده انتشار",
    notes,
    renderedAt,
    renderReport: render,
    qaReport: qa
  };
}
