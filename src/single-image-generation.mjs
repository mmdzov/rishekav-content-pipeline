function truncateAtWord(value, max) {
  const text = String(value ?? "").trim().replace(/\s+/g, " ");
  if (text.length <= max) return text;
  const clipped = text.slice(0, max - 1);
  const boundary = clipped.lastIndexOf(" ");
  return (boundary > max * 0.65 ? clipped.slice(0, boundary) : clipped).trimEnd() + "…";
}

export function buildSingleImagePayload({ postId, post }) {
  if (!post || !Array.isArray(post.slides) || post.slides.length < 6 || post.slides.length > 8) {
    throw new Error("Single-image generation requires the complete reviewed 6–8-slide argument.");
  }
  const cover = post.slides[0];
  const conclusion = post.slides.at(-1);
  const headline = String(cover?.title ?? "").trim();
  const body = truncateAtWord(cover?.body ?? "", 420);
  const eyebrow = truncateAtWord(cover?.eyebrow ?? "", 80);
  const emphasis = truncateAtWord(conclusion?.title ?? "", 120);
  const image = {
    headline,
    body,
    altText: truncateAtWord([headline, body, emphasis].filter(Boolean).join(" — "), 1000),
    visual: { type: "statement", kicker: "نکتهٔ محوری", emphasis }
  };
  if (eyebrow) image.eyebrow = eyebrow;
  return {
    postId,
    format: "single_image",
    title: post.title,
    caption: post.caption,
    image
  };
}
