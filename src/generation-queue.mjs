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
