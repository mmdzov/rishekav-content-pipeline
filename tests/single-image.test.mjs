import test from "node:test";
import assert from "node:assert/strict";
import { validateSingleImagePayload, singleImageVisualType } from "../src/single-image-contract.mjs";

const valid = {
  postId: "RSK-I-001", format: "single_image",
  title: "فروش بالا همیشه به معنی پول بیشتر نیست",
  caption: "این کپشن برای آزمون قرارداد داده تک‌تصویری نوشته شده و بیش از سی نویسه دارد.",
  image: {
    headline: "فروش بالا، الزاماً یعنی پول بیشتر نیست.",
    body: "سود و نقدینگی دو مفهوم متفاوت‌اند.",
    altText: "پوستر درباره تفاوت فروش، سود و جریان نقدی.",
    designBrief: { independent: true, concept: "فروش و پول نقد دو مفهوم متفاوت هستند.", takeaway: "ثبت فروش به معنی دریافت فوری پول نیست.", visualMechanism: "زمان ثبت فروش و زمان وصول پول در دو نقطه جدا نمایش داده شوند.", layout: "دو ستون ساده با یک پیکان زمانی میان ثبت و وصول پول.", essentialText: "فروش ثبت‌شده ≠ پول وصول‌شده" },
    visual: { type: "statement", kicker: "یک تمایز مهم", emphasis: "فروش ≠ سود ≠ جریان نقدی" }
  }
};

test("accepts a valid single-image payload", () => {
  assert.equal(validateSingleImagePayload(structuredClone(valid)).format, "single_image");
});
test("rejects a carousel payload", () => {
  const payload = structuredClone(valid); payload.format = "carousel";
  assert.throws(() => validateSingleImagePayload(payload), /format must be/);
});
test("rejects a missing independent design brief", () => {
  const payload = structuredClone(valid); delete payload.image.designBrief;
  assert.throws(() => validateSingleImagePayload(payload), /independent single-image designBrief/);
});
test("rejects a design brief that does not declare an independent composition", () => {
  const payload = structuredClone(valid); payload.image.designBrief.independent = false;
  assert.throws(() => validateSingleImagePayload(payload), /independent=true/);
});
test("rejects missing alt text", () => {
  const payload = structuredClone(valid); delete payload.image.altText;
  assert.throws(() => validateSingleImagePayload(payload), /altText/);
});
test("rejects unsupported visual type", () => {
  const payload = structuredClone(valid); payload.image.visual = { type: "network" };
  assert.throws(() => validateSingleImagePayload(payload), /visual type/);
});
test("validates quote visual", () => {
  const payload = structuredClone(valid);
  payload.image.visual = { type: "quote", quote: "یک نقل‌قول آزمایشی معتبر برای بررسی قرارداد داده." };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "quote");
});
test("validates metric visual", () => {
  const payload = structuredClone(valid);
  payload.image.visual = { type: "metric", value: "۳۲٪", label: "نمونه شاخص", context: "زمینه اختیاری" };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "metric");
});
test("rejects foreign scripts in single-image reader-facing copy", () => {
  const payload = structuredClone(valid); payload.image.headline = "متن آلوده कलंक";
  assert.throws(() => validateSingleImagePayload(payload), /foreign scripts/);
});
test("rejects oversized caption", () => {
  const payload = structuredClone(valid); payload.caption = "ا".repeat(2201);
  assert.throws(() => validateSingleImagePayload(payload), /Caption/);
});
