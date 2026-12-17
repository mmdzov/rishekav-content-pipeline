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
test("validates a two-sided comparison visual", () => {
  const payload = structuredClone(valid);
  payload.image.visual = {
    type: "comparison",
    right: { label: "فروش ثبت‌شده", detail: "مبلغی که در حساب‌ها به‌عنوان فروش ثبت شده است." },
    left: { label: "پول وصول‌شده", detail: "مبلغی که مشتری واقعاً به حساب واریز کرده است." },
    takeaway: "برای پرداخت هزینه‌ها، پول وصول‌شده اهمیت دارد."
  };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "comparison");
});
test("validates a short timeline with 2–4 distinct steps", () => {
  const payload = structuredClone(valid);
  payload.image.visual = {
    type: "timeline",
    items: [
      { title: "ثبت سفارش", detail: "مشتری سفارش خود را ثبت می‌کند." },
      { title: "ارسال کالا", detail: "فروشنده کالا را برای مشتری می‌فرستد." },
      { title: "دریافت پول", detail: "وجه سفارش به حساب فروشنده می‌رسد." }
    ],
    result: "زمان ثبت سفارش و دریافت پول می‌تواند متفاوت باشد."
  };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "timeline");
});
test("validates a process flow visual", () => {
  const payload = structuredClone(valid);
  payload.image.visual = {
    type: "flow",
    items: [
      { title: "مشاهده", detail: "اطلاعات اولیه را جمع‌آوری کن." },
      { title: "مقایسه", detail: "گزینه‌ها را با معیار یکسان بسنج." },
      { title: "تصمیم", detail: "بر اساس شواهد انتخاب کن." }
    ],
    outcome: "تصمیم را با معیار روشن و شواهد بگیر."
  };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "flow");
});
test("validates a cause-and-effect visual", () => {
  const payload = structuredClone(valid);
  payload.image.visual = {
    type: "cause_effect",
    cause: { title: "وصول دیرهنگام", detail: "مشتری دیرتر از موعد پول را پرداخت می‌کند." },
    effect: { title: "کمبود نقدینگی", detail: "کسب‌وکار برای پرداخت هزینه‌های جاری پول کافی ندارد." },
    mechanism: "زمان ورود پول از زمان سررسید هزینه‌ها عقب می‌ماند."
  };
  assert.equal(singleImageVisualType(validateSingleImagePayload(payload)), "cause_effect");
});
test("rejects timeline payloads with too few steps", () => {
  const payload = structuredClone(valid);
  payload.image.visual = { type: "timeline", items: [{ title: "شروع", detail: "مرحله نخست اتفاق می‌افتد." }] };
  assert.throws(() => validateSingleImagePayload(payload), /timeline visual requires 2–4 steps/);
});
test("rejects foreign scripts in single-image reader-facing copy", () => {
  const payload = structuredClone(valid); payload.image.headline = "متن آلوده कलंक";
  assert.throws(() => validateSingleImagePayload(payload), /foreign scripts/);
});
test("rejects oversized caption", () => {
  const payload = structuredClone(valid); payload.caption = "ا".repeat(2201);
  assert.throws(() => validateSingleImagePayload(payload), /Caption/);
});
