import test from "node:test";
import assert from "node:assert/strict";
import { validateSingleImagePayload } from "../src/single-image-contract.mjs";
import { buildInstagramPublishAction } from "../src/instagram-publish-plan.mjs";
import { findExactPublishedPost } from "../src/windsor-publish-reconciliation.mjs";

const payload = {
  postId: "RSK-TEST-SINGLE-1",
  format: "single_image",
  title: "چرا بعد از انتخاب، شواهد مخالف را کم‌اهمیت می‌کنیم؟",
  caption: "گاهی بعد از انتخاب، اطلاعات همسو را بیشتر می‌بینیم و شواهد مخالف را کم‌وزن‌تر می‌کنیم.\n\n#ریشه_کاو",
  image: {
    eyebrow: "روان‌شناسی و رفتار",
    headline: "بعد از انتخاب، هنوز دنبال حقیقتیم؛ یا دنبال تأیید؟",
    body: "گاهی تصمیم را می‌گیریم و بعد شواهد همسو را جدی‌تر می‌گیریم.",
    visual: { type: "statement", kicker: "سوگیری پس از تصمیم", emphasis: "تصمیمت را با شواهد بسنج." },
    designBrief: { independent: true, concept: "پس از انتخاب، ذهن ممکن است شواهد همسو را مهم‌تر ببیند.", takeaway: "برای ارزیابی تصمیم، شواهد مخالف را هم بررسی کن.", visualMechanism: "دو مسیر شواهد همسو و مخالف با وزن‌دهی متفاوت در ذهن نشان داده شوند.", layout: "دو ستون روبه‌رو که به یک تصمیم مشترک می‌رسند و وزن هر مسیر مقایسه می‌شود.", essentialText: "فقط دنبال تأیید تصمیم نباش" },
    altText: "پوستر فارسی درباره ترجیح اطلاعات همسو پس از تصمیم‌گیری."
  }
};

test("validates the single-image payload contract", () => {
  assert.equal(validateSingleImagePayload(payload), payload);
});

test("rejects a single-image payload without non-empty alt text", () => {
  const invalid = structuredClone(payload);
  invalid.image.altText = "   ";
  assert.throws(() => validateSingleImagePayload(invalid), /altText/);
});

test("rejects a single-image payload with the wrong format", () => {
  const invalid = structuredClone(payload);
  invalid.format = "carousel";
  assert.throws(() => validateSingleImagePayload(invalid), /format must be "single_image"/);
});

test("builds an Instagram IMAGE post with exactly one uploaded URL and alt text", () => {
  const action = buildInstagramPublishAction(payload, ["https://cdn.example/image.jpg"], "17841410560926534");
  assert.deepEqual(action, {
    account: "17841410560926534",
    action: "create_image_post",
    params: {
      image_url: "https://cdn.example/image.jpg",
      caption: payload.caption,
      alt_text: payload.image.altText
    }
  });
});

test("rejects zero or multiple uploaded images for a single-image post", () => {
  assert.throws(() => buildInstagramPublishAction(payload, [], "account"), /exactly one uploaded image/);
  assert.throws(() => buildInstagramPublishAction(payload, ["https://cdn.example/1.jpg", "https://cdn.example/2.jpg"], "account"), /exactly one uploaded image/);
});

test("reconciles an exact recent Instagram IMAGE after an ambiguous publish response", () => {
  const caption = payload.caption;
  const attemptedAt = "2026-12-15T21:00:00.000Z";
  const imagePost = {
    media_id: "18106150481183764",
    media_caption: caption,
    media_permalink: "https://www.instagram.com/p/Dg-NByajIm_/",
    media_type: "IMAGE",
    timestamp: "2026-12-15T21:01:20+0000"
  };
  const result = findExactPublishedPost([imagePost], caption, attemptedAt, Date.parse("2026-12-15T21:02:00Z"), "IMAGE");
  assert.equal(result.length, 1);
  assert.equal(result[0].media_id, imagePost.media_id);
});

test("does not reconcile an IMAGE as a carousel or accept a different caption", () => {
  const imagePost = {
    media_id: "18106150481183764",
    media_caption: payload.caption,
    media_permalink: "https://www.instagram.com/p/Dg-NByajIm_/",
    media_type: "IMAGE",
    timestamp: "2026-12-15T21:01:20+0000"
  };
  const now = Date.parse("2026-12-15T21:02:00Z");
  assert.equal(findExactPublishedPost([imagePost], payload.caption, "2026-12-15T21:00:00Z", now).length, 0);
  assert.equal(findExactPublishedPost([imagePost], "different caption", "2026-12-15T21:00:00Z", now, "IMAGE").length, 0);
});
