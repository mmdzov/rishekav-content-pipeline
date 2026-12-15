import test from "node:test";
import assert from "node:assert/strict";
import { buildInstagramPublishAction } from "../src/instagram-publish-plan.mjs";

test("builds a single-image action with alt text", () => {
  const payload = { format: "single_image", caption: "caption", image: { altText: "alt description" } };
  assert.deepEqual(buildInstagramPublishAction(payload, ["https://cdn.example/image.jpg"], "account-1"), {
    account: "account-1",
    action: "create_image_post",
    params: { image_url: "https://cdn.example/image.jpg", caption: "caption", alt_text: "alt description" }
  });
});
test("rejects single-image publishing with multiple images", () => {
  const payload = { format: "single_image", caption: "caption", image: { altText: "alt description" } };
  assert.throws(() => buildInstagramPublishAction(payload, ["https://cdn.example/a.jpg", "https://cdn.example/b.jpg"], "account-1"), /exactly one/);
});
test("preserves carousel action and slide ordering", () => {
  const payload = { caption: "caption", slides: [{}, {}] };
  assert.deepEqual(buildInstagramPublishAction(payload, ["https://cdn.example/1.jpg", "https://cdn.example/2.jpg"], "account-1"), {
    account: "account-1",
    action: "create_carousel_post",
    params: { image_urls: ["https://cdn.example/1.jpg", "https://cdn.example/2.jpg"], caption: "caption" }
  });
});
