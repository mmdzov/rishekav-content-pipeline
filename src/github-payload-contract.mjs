import { validateCarouselPayload } from "./content-guards.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

function extractRendererPayloads(markdown) {
  const payloads = [];
  const pattern = /```json\s*([\s\S]*?)\`\`\`/gi;
  for (const match of String(markdown ?? "").matchAll(pattern)) {
    try {
      const parsed = JSON.parse(match[1].trim());
      if (parsed && typeof parsed === "object" && typeof parsed.postId === "string" &&
          (Array.isArray(parsed.slides) || parsed.format === "single_image")) {
        payloads.push(parsed);
      }
    } catch {
      // Ignore unrelated JSON fences; exactly one valid renderer payload is required.
    }
  }
  return payloads;
}

export function resolveGitHubPayload({ record, expectedStatus = "آماده انتشار" }) {
  if (!record || typeof record !== "object" || typeof record.id !== "string") {
    throw new Error("GitHub content record is missing or invalid.");
  }
  const allowedStatuses = new Set(["در حال تولید", "آماده انتشار"]);
  if (!allowedStatuses.has(expectedStatus)) {
    throw new Error("Expected content status is not supported.");
  }
  if (record.editorialStatus !== expectedStatus) {
    throw new Error('GitHub content editorialStatus must be "' + expectedStatus + '"; current status is ' + (record.editorialStatus || "missing") + ".");
  }
  const payloads = extractRendererPayloads(record.bodyMarkdown);
  if (payloads.length !== 1) {
    throw new Error("Expected exactly one valid renderer JSON payload in GitHub bodyMarkdown; found " + payloads.length + ".");
  }
  const payload = payloads[0];
  if (record.format === "تک‌تصویری") {
    if (payload.format !== "single_image") {
      throw new Error('GitHub format is "تک‌تصویری" but the renderer payload is not "single_image".');
    }
    return validateSingleImagePayload(payload);
  }
  if (record.format === "اسلایدی") {
    if (payload.format === "single_image") {
      throw new Error('GitHub format is "اسلایدی" but the renderer payload is "single_image".');
    }
    return validateCarouselPayload(payload);
  }
  throw new Error("Unsupported or missing GitHub content format: " + (record.format || "missing") + ".");
}
