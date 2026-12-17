import { isPublicationDue } from "./publication-schedule.mjs";

function normalize(value) {
  return String(value ?? "").normalize("NFKC")
    .replaceAll("\u200e", "").replaceAll("\u200f", "")
    .replaceAll("\u202a", "").replaceAll("\u202b", "")
    .replaceAll("\u202c", "").replaceAll("\u202d", "")
    .replaceAll("\u202e", "").trim();
}

function propertyValue(property) {
  if (property === null || property === undefined) return "";
  if (typeof property === "string" || typeof property === "number") return normalize(property);
  const selected = property.status?.name ?? property.status ?? property.select?.name ?? property.select;
  if (typeof selected === "string") return normalize(selected);
  if (property.url !== undefined) return normalize(property.url);
  if (Array.isArray(property.title)) return normalize(property.title.map(part => part.plain_text || part.text?.content || "").join(""));
  if (Array.isArray(property.rich_text)) return normalize(property.rich_text.map(part => part.plain_text || part.text?.content || "").join(""));
  if (property.formula?.string !== undefined) return normalize(property.formula.string);
  if (property.number !== undefined && property.number !== null) return String(property.number);
  return "";
}

export function isPublishCandidate(page, now = new Date()) {
  const properties = page?.properties ?? {};
  return propertyValue(properties["وضعیت"]) === "آماده انتشار"
    && propertyValue(properties["وضعیت انتشار"]) === "آماده"
    && !propertyValue(properties["شناسه رسانه"])
    && !propertyValue(properties["لینک انتشار"])
    && isPublicationDue(page, now);
}

export function selectOldestPublishCandidate(pages, now = new Date()) {
  for (const page of pages ?? []) {
    if (isPublishCandidate(page, now)) return page;
  }
  return null;
}
