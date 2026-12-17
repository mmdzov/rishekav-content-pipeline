function readProperty(property) {
  if (!property) return "";
  if (typeof property === "string" || typeof property === "number") return String(property).trim();
  const selected = property.status?.name ?? property.select?.name ?? "";
  if (selected) return String(selected).trim();
  if (property.url) return String(property.url).trim();
  if (Array.isArray(property.title)) return property.title.map(part => part.plain_text ?? part.text?.content ?? "").join("").trim();
  if (Array.isArray(property.rich_text)) return property.rich_text.map(part => part.plain_text ?? part.text?.content ?? "").join("").trim();
  return "";
}

const supportedFormats = new Set(["اسلایدی", "تک‌تصویری"]);

export function isGenerationCandidate(page) {
  const properties = page?.properties ?? {};
  const editorialStatus = readProperty(properties["وضعیت"]);
  const publicationStatus = readProperty(properties["وضعیت انتشار"]);
  const format = readProperty(properties["قالب"]);
  const mediaId = readProperty(properties["شناسه رسانه"]);
  const permalink = readProperty(properties["لینک انتشار"]);

  return editorialStatus === "در حال تولید"
    && publicationStatus === "آماده"
    && supportedFormats.has(format)
    && !mediaId
    && !permalink;
}

export function selectGenerationBatch(pages, limit = 5) {
  if (!Number.isInteger(limit) || limit < 1 || limit > 5) {
    throw new RangeError("Generation batch limit must be an integer between 1 and 5.");
  }
  const selected = [];
  const seen = new Set();
  for (const page of pages ?? []) {
    const id = String(page?.id ?? "").trim();
    if (!id || seen.has(id) || !isGenerationCandidate(page)) continue;
    seen.add(id);
    selected.push(id);
    if (selected.length === limit) break;
  }
  return selected;
}
