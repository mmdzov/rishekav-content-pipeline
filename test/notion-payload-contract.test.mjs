import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolveNotionPayload } from "../src/notion-payload-contract.mjs";

const carousel = JSON.parse(readFileSync(new URL("../fixtures/post-01.json", import.meta.url), "utf8"));
const singleImage = JSON.parse(readFileSync(new URL("../fixtures/single-image-01.json", import.meta.url), "utf8"));
const page = (status = "آماده انتشار", format = "اسلایدی") => ({
  properties: {
    "وضعیت": { select: { name: status } },
    "قالب": { select: { name: format } }
  }
});
const block = payload => ({
  type: "code",
  code: {
    language: "json",
    rich_text: [{ plain_text: JSON.stringify(payload) }]
  }
});

test("resolves one valid approved carousel payload", () => {
  const result = resolveNotionPayload({
    page: page("آماده انتشار", "اسلایدی"),
    blocks: [block(carousel)]
  });
  assert.equal(result.postId, carousel.postId);
  assert.equal(result.slides.length, carousel.slides.length);
});

test("resolves one valid approved single-image payload", () => {
  const result = resolveNotionPayload({
    page: page("آماده انتشار", "تک‌تصویری"),
    blocks: [block(singleImage)]
  });
  assert.equal(result.postId, singleImage.postId);
  assert.equal(result.format, "single_image");
});

test("supports the explicit in-progress recovery status only when requested", () => {
  const result = resolveNotionPayload({
    page: page("در حال تولید", "اسلایدی"),
    blocks: [block(carousel)],
    expectedStatus: "در حال تولید"
  });
  assert.equal(result.postId, carousel.postId);
});

test("rejects a status mismatch and a missing status", () => {
  assert.throws(() => resolveNotionPayload({
    page: page("پیش‌نویس", "اسلایدی"),
    blocks: [block(carousel)]
  }), /status must be/);
  assert.throws(() => resolveNotionPayload({
    page: { properties: { "قالب": { select: { name: "اسلایدی" } } } },
    blocks: [block(carousel)]
  }), /current status is missing/);
});

test("rejects unsupported or missing Notion format", () => {
  assert.throws(() => resolveNotionPayload({
    page: page("آماده انتشار", "استوری"),
    blocks: [block(carousel)]
  }), /Unsupported or missing Notion/);
});

test("ignores unrelated malformed JSON but still requires one renderer payload", () => {
  const malformed = { type: "code", code: { language: "json", rich_text: [{ plain_text: "{broken" }] } };
  const prose = { type: "paragraph", paragraph: { rich_text: [{ plain_text: "not a payload" }] } };
  const result = resolveNotionPayload({
    page: page(),
    blocks: [malformed, prose, block(carousel)]
  });
  assert.equal(result.postId, carousel.postId);
});

test("rejects zero or multiple renderer payloads", () => {
  assert.throws(() => resolveNotionPayload({
    page: page(),
    blocks: [{ type: "paragraph" }]
  }), /found 0/);
  assert.throws(() => resolveNotionPayload({
    page: page(),
    blocks: [block(carousel), block({ ...carousel, postId: "SECOND" })]
  }), /found 2/);
});

test("rejects a payload whose format conflicts with the Notion format property", () => {
  assert.throws(() => resolveNotionPayload({
    page: page("آماده انتشار", "تک‌تصویری"),
    blocks: [block(carousel)]
  }), /not format "single_image"/);
  assert.throws(() => resolveNotionPayload({
    page: page("آماده انتشار", "اسلایدی"),
    blocks: [block(singleImage)]
  }), /payload is single_image/);
});

test("rejects a matching JSON block that violates the carousel contract", () => {
  const invalid = { ...carousel, slides: [{ type: "cover", title: "", body: "" }] };
  assert.throws(() => resolveNotionPayload({
    page: page(),
    blocks: [block(invalid)]
  }), /Carousel payload contract failed/);
});
