import { validateCarouselPayload } from "./content-guards.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

function parseMarkdownJson(source) {
  let inString = false;
  let escaped = false;
  let normalized = "";
  for (let index = 0; index < source.length; index += 1) {
    const character = source[index];
    if (inString) {
      if (escaped) {
        normalized += character;
        escaped = false;
      } else if (character === "\\") {
        normalized += character;
        escaped = true;
      } else if (character === '"') {
        normalized += character;
        inString = false;
      } else if (character === "\n") {
        normalized += "\\n";
      } else if (character === "\r") {
        normalized += "\\r";
      } else if (character === "\t") {
        normalized += "\\t";
      } else if (character.charCodeAt(0) < 0x20) {
        normalized += "\\u" + character.charCodeAt(0).toString(16).padStart(4, "0");
      } else {
        normalized += character;
      }
    } else {
      normalized += character;
      if (character === '"') inString = true;
    }
  }
  return JSON.parse(normalized);
}

function extractRendererPayloads(markdown) {
  const payloads = [];
  const pattern = /```json\s*([\s\S]*?)```/gi;
  for (const match of String(markdown ?? "").matchAll(pattern)) {
    try {
      const parsed = parseMarkdownJson(match[1].trim());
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
  const payloads = record.rendererPayload && typeof record.rendererPayload === "object"
    ? [record.rendererPayload]
    : extractRendererPayloads(record.bodyMarkdown);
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
