function stableJson(value) {
  if (Array.isArray(value)) return "[" + value.map(stableJson).join(",") + "]";
  if (value && typeof value === "object") {
    return "{" + Object.keys(value).sort().map(key => JSON.stringify(key) + ":" + stableJson(value[key])).join(",") + "}";
  }
  return JSON.stringify(value);
}

function assertMetricsStore(store, label) {
  if (!store || store.version !== 1 || !Array.isArray(store.queue) || !Array.isArray(store.snapshots)) {
    throw new TypeError(label + " must be a version-1 metrics store with queue and snapshots arrays.");
  }
}

function mergeById(existingRows, importedRows, label) {
  const rows = new Map();
  for (const row of existingRows) {
    if (!row || typeof row.id !== "string" || !row.id.trim()) throw new Error(label + " contains a row without an ID.");
    if (rows.has(row.id)) throw new Error(label + " contains duplicate existing ID: " + row.id);
    rows.set(row.id, row);
  }

  const additions = [];
  const unchanged = [];
  for (const row of importedRows) {
    if (!row || typeof row.id !== "string" || !row.id.trim()) throw new Error(label + " import contains a row without an ID.");
    const current = rows.get(row.id);
    if (!current) {
      rows.set(row.id, row);
      additions.push(row);
      continue;
    }
    if (stableJson(current) !== stableJson(row)) {
      throw new Error(label + " ID collision has different data: " + row.id);
    }
    unchanged.push(row.id);
  }
  return { rows: [...rows.values()], additions, unchanged };
}

/**
 * Builds a deterministic, review-only merge plan. It never writes to the
 * runtime metrics store or calls Windsor/Notion/GitHub.
 */
export function buildHistoricalMetricsImportPlan({ currentStore, historicalArchive }) {
  assertMetricsStore(currentStore, "Current metrics store");
  if (!historicalArchive || historicalArchive.version !== 1 ||
      !Array.isArray(historicalArchive.queue) || !Array.isArray(historicalArchive.snapshots)) {
    throw new TypeError("Historical archive must contain version-1 queue and snapshots arrays.");
  }

  const queue = mergeById(currentStore.queue, historicalArchive.queue, "Metrics queue");
  const snapshots = mergeById(currentStore.snapshots, historicalArchive.snapshots, "Metrics snapshots");
  const target = {
    ...currentStore,
    queue: queue.rows.sort((a, b) => String(a.dueAt || "").localeCompare(String(b.dueAt || ""))),
    snapshots: snapshots.rows.sort((a, b) => String(a.capturedAt || "").localeCompare(String(b.capturedAt || "")))
  };

  return {
    version: 1,
    kind: "review-only-historical-metrics-import-plan",
    source: "notion-export",
    writesPerformed: false,
    externalCallsPerformed: false,
    current: {
      queueRows: currentStore.queue.length,
      snapshots: currentStore.snapshots.length
    },
    historical: {
      queueRows: historicalArchive.queue.length,
      snapshots: historicalArchive.snapshots.length
    },
    additions: {
      queueRows: queue.additions.length,
      snapshots: snapshots.additions.length
    },
    unchangedDuplicateIds: {
      queue: queue.unchanged,
      snapshots: snapshots.unchanged
    },
    target
  };
}
