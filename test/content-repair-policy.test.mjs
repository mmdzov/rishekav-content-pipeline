import test from "node:test";
import assert from "node:assert/strict";
import { createContentRepairAllowance, reserveContentRepairAllowance } from "../src/content-repair-policy.mjs";

test("Persian and structural repair have independent single-use allowances", () => {
  const allowance = createContentRepairAllowance();
  assert.equal(reserveContentRepairAllowance(allowance, "persian_language_repair"), "persian_language_repair");
  assert.equal(reserveContentRepairAllowance(allowance, "counterpoints_repair"), "counterpoints_repair");
  assert.equal(reserveContentRepairAllowance(allowance, "structural_repair"), "structural_repair");
  assert.throws(() => reserveContentRepairAllowance(allowance, "persian_language_repair"), /already been consumed/);
  assert.throws(() => reserveContentRepairAllowance(allowance, "counterpoints_repair"), /already been consumed/);
  assert.throws(() => reserveContentRepairAllowance(allowance, "structural_repair"), /already been consumed/);
});

test("unknown repair stages fail closed", () => {
  const allowance = createContentRepairAllowance();
  assert.throws(() => reserveContentRepairAllowance(allowance, "unbounded_retry"), /Unknown content repair stage/);
  assert.equal(allowance.size, 0);
});

test("invalid allowance containers fail closed", () => {
  assert.throws(() => reserveContentRepairAllowance({}, "structural_repair"), /must be a Set/);
});
