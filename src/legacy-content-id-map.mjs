export function buildLegacyContentIdMap(contentRecords) {
  if (!Array.isArray(contentRecords)) throw new TypeError("Canonical content records must be an array.");
  const stableIds = new Set();
  const legacyToStable = new Map();

  for (const record of contentRecords) {
    if (!record || typeof record.id !== "string" || !/^RSK-C-[0-9]+$/.test(record.id)) {
      throw new Error("Every canonical content record must have a stable RSK-C ID.");
    }
    if (stableIds.has(record.id)) throw new Error("Duplicate canonical content ID: " + record.id);
    stableIds.add(record.id);

    const legacy = record.legacyNotionContentId;
    if (legacy == null || legacy === "") continue;
    if (typeof legacy !== "string" || !/^\d+$/.test(legacy)) {
      throw new Error("Invalid legacyNotionContentId on " + record.id);
    }
    if (legacyToStable.has(legacy)) {
      throw new Error("Legacy Notion content ID maps to multiple canonical records: " + legacy);
    }
    legacyToStable.set(legacy, record.id);
  }

  return Object.freeze({ stableIds, legacyToStable });
}

export function resolveCanonicalContentId(contentRecords, inputId) {
  if (typeof inputId !== "string" || !inputId.trim()) throw new TypeError("A content ID is required.");
  const id = inputId.trim();
  const map = buildLegacyContentIdMap(contentRecords);
  if (/^RSK-C-[0-9]+$/.test(id)) {
    if (!map.stableIds.has(id)) throw new Error("Unknown canonical content ID: " + id);
    return id;
  }
  if (!/^\d+$/.test(id)) throw new Error("Unsupported legacy content ID format: " + id);
  const resolved = map.legacyToStable.get(id);
  if (!resolved) throw new Error("No canonical content record matches legacy Notion ID: " + id);
  return resolved;
}
