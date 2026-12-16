import { validateCarouselPayload } from "./content-guards.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

function codeText(block) {
  return (block.code?.rich_text || [])
    .map(part => part.plain_text ?? part.text?.content ?? "")
    .join("");
}

export function resolveNotionPayload({ page, blocks, expectedStatus = "آماده انتشار" }) {
  if (!page || typeof page !== "object") throw new Error("Notion page response is missing or invalid.");
  const statusProperty = page.properties?.["وضعیت"];
  const status = statusProperty?.select?.name ?? statusProperty?.status?.name ?? null;
  if (status !== expectedStatus) {
    throw new Error(`Notion page status must be "${expectedStatus}"; current status is ${status || "missing"}.`);
  }

  const notionFormat = page.properties?.["قالب"]?.select?.name ?? null;
  const jsonBlocks = (Array.isArray(blocks) ? blocks : []).filter(
    block => block.type === "code" && String(block.code?.language || "").toLowerCase() === "json"
  );
  const validPayloads = [];
  for (const block of jsonBlocks) {
    const source = codeText(block).trim();
    if (!source) continue;
    try {
      const parsed = JSON.parse(source);
      if (parsed && typeof parsed.postId === "string" &&
          (Array.isArray(parsed.slides) || parsed.format === "single_image")) {
        validPayloads.push(parsed);
      }
    } catch {
      // Ignore unrelated or malformed JSON blocks; require exactly one valid renderer payload.
    }
  }
  if (validPayloads.length !== 1) {
    throw new Error(`Expected exactly one valid renderer JSON block on the Notion page; found ${validPayloads.length}.`);
  }

  const rawPost = validPayloads[0];
  if (notionFormat === "تک‌تصویری") {
    if (rawPost.format !== "single_image") {
      throw new Error('Notion قالب is "تک‌تصویری" but the JSON payload is not format "single_image".');
    }
    return validateSingleImagePayload(rawPost);
  }
  if (notionFormat === "اسلایدی") {
    if (rawPost.format === "single_image") {
      throw new Error('Notion قالب is "اسلایدی" but the JSON payload is single_image.');
    }
    return validateCarouselPayload(rawPost);
  }
  throw new Error("Unsupported or missing Notion قالب: " + (notionFormat || "missing") +
    ". Only تک‌تصویری and اسلایدی are enabled.");
}
