import test from "node:test";
import assert from "node:assert/strict";
import { isPublicationDue } from "../src/publication-schedule.mjs";

const page = (start) => ({ properties: { "تاریخ انتشار": { date: start ? { start } : null } } });

test("legacy records without a planned date remain immediately eligible", () => {
  assert.equal(isPublicationDue(page(null), new Date("2026-12-17T12:00:00.000Z")), true);
  assert.equal(isPublicationDue({ properties: {} }, new Date("2026-12-17T12:00:00.000Z")), true);
});

test("a planned datetime is not due before its instant", () => {
  assert.equal(isPublicationDue(page("2026-12-17T13:00:00.000Z"), new Date("2026-12-17T12:59:59.999Z")), false);
});

test("a planned datetime becomes due at its exact instant", () => {
  assert.equal(isPublicationDue(page("2026-12-17T13:00:00.000Z"), new Date("2026-12-17T13:00:00.000Z")), true);
});

test("timezone offsets are compared as absolute instants", () => {
  assert.equal(isPublicationDue(page("2026-12-17T16:30:00+03:30"), new Date("2026-12-17T13:00:00.000Z")), true);
  assert.equal(isPublicationDue(page("2026-12-17T16:30:00+03:30"), new Date("2026-12-17T12:59:59.999Z")), false);
});

test("date-only, malformed, and invalid current times fail closed", () => {
  assert.equal(isPublicationDue(page("2026-12-17"), new Date("2026-12-18T00:00:00.000Z")), false);
  assert.equal(isPublicationDue(page("not-a-date"), new Date("2026-12-18T00:00:00.000Z")), false);
  assert.equal(isPublicationDue(page("2026-12-17T10:00:00Z"), new Date("invalid")), false);
});
