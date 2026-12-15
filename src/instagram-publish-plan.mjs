export function buildInstagramPublishAction(payload, imageUrls, account) {
  if (!payload || typeof payload !== "object" || !Array.isArray(imageUrls) || !account) {
    throw new Error("A validated payload, uploaded image URL list, and account are required.");
  }
  if (payload.format === "single_image") {
    if (imageUrls.length !== 1 || typeof payload.image?.altText !== "string" || !payload.image.altText.trim()) {
      throw new Error("Single-image publication requires exactly one uploaded image and non-empty alt text.");
    }
    return {
      account,
      action: "create_image_post",
      params: { image_url: imageUrls[0], caption: payload.caption, alt_text: payload.image.altText }
    };
  }
  if (!Array.isArray(payload.slides) || imageUrls.length !== payload.slides.length) {
    throw new Error("Carousel publication requires one uploaded URL per slide.");
  }
  return {
    account,
    action: "create_carousel_post",
    params: { image_urls: imageUrls, caption: payload.caption }
  };
}
