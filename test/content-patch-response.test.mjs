import test from "node:test";
import assert from "node:assert/strict";
import { parseContentPatchResponse } from "../src/content-patch-response.mjs";

const targets = ["slides[1].body", "slides[2].title"];
const valid = JSON.stringify({ patches: [
  { target: targets[0], value: "متن اصلاح‌شده" },
  { target: targets[1], value: "عنوان اصلاح‌شده" }
] });

test("accepts exact one-to-one replacements for authorized targets", () => {
  assert.deepEqual(parseContentPatchResponse(valid, targets), [
    { target: targets[0], value: "متن اصلاح‌شده" },
    { target: targets[1], value: "عنوان اصلاح‌شده" }
  ]);
});

test("rejects malformed JSON and prose-wrapped JSON", () => {
  assert.throws(() => parseContentPatchResponse("{", targets), /strict JSON/);
  assert.throws(() => parseContentPatchResponse("Here is JSON: " + valid, targets), /strict JSON/);
});

test("rejects extra root and patch-item fields", () => {
  assert.throws(() => parseContentPatchResponse(JSON.stringify({ patches: [], post: {} }), targets), /only a patches array/);
  assert.throws(() => parseContentPatchResponse(JSON.stringify({ patches: [{ target: targets[0], value: "x", reason: "y" }, { target: targets[1], value: "z" }] }), targets), /only target and value/);
});

test("rejects missing, duplicate, unauthorized, unsafe and blank targets", () => {
  for (const patches of [
    [{ target: targets[0], value: "x" }],
    [{ target: targets[0], value: "x" }, { target: targets[0], value: "y" }],
    [{ target: targets[0], value: "x" }, { target: "slides[9].body", value: "y" }],
    [{ target: "research.claims[0].claim", value: "x" }, { target: targets[1], value: "y" }],
    [{ target: targets[0], value: " " }, { target: targets[1], value: "y" }]
  ]) assert.throws(() => parseContentPatchResponse(JSON.stringify({ patches }), targets));
});

test("rejects invalid or duplicate authorization sets", () => {
  assert.throws(() => parseContentPatchResponse(valid, []), /Authorized/);
  assert.throws(() => parseContentPatchResponse(valid, [targets[0], targets[0]]), /Authorized/);
  assert.throws(() => parseContentPatchResponse(valid, ["research.claims[0].claim", targets[1]]), /Authorized/);
});
