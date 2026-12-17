const CONTENT_REPAIR_STAGES = new Set(["persian_language_repair", "counterpoints_repair", "structural_repair"]);

export function createContentRepairAllowance() {
  return new Set();
}

export function reserveContentRepairAllowance(used, stage) {
  if (!(used instanceof Set)) throw new TypeError("Content repair allowance must be a Set.");
  if (!CONTENT_REPAIR_STAGES.has(stage)) throw new Error("Unknown content repair stage: " + stage);
  if (used.has(stage)) throw new Error("The " + stage + " repair allowance has already been consumed; failing closed.");
  used.add(stage);
  return stage;
}
