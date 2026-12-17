function truncateAtWord(value, max) {
  const text = String(value ?? "").trim().replace(/\\s+/g, " ");
  if (text.length <= max) return text;
  const clipped = text.slice(0, max - 1);
  const boundary = clipped.lastIndexOf(" ");
  return (boundary > max * 0.65 ? clipped.slice(0, boundary) : clipped).trimEnd() + "…";
}

export function buildSingleImagePayload({ postId, post, image }) {
  if (!post || typeof post !== "object" || Array.isArray(post)) {
    throw new Error("Single-image generation requires post metadata.");
  }
  if (!image || typeof image !== "object" || Array.isArray(image)) {
    throw new Error("Single-image generation requires an independently authored image payload; carousel-derived content is not supported.");
  }
  const independentImage = {
    ...image,
    headline: truncateAtWord(image.headline, 180),
    body: truncateAtWord(image.body, 420),
    altText: truncateAtWord(image.altText, 1000)
  };
  if (image.eyebrow) independentImage.eyebrow = truncateAtWord(image.eyebrow, 80);
  return {
    postId,
    format: "single_image",
    title: post.title,
    caption: post.caption,
    image: independentImage
  };
}
