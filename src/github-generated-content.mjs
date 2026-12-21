import { validateCarouselPayload } from "./content-guards.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

export function nextGitHubContentId(records) {
  let maximum = 0;
  for (const record of records ?? []) {
    const match = /^RSK-C-([0-9]+)$/.exec(String(record?.id ?? ""));
    if (match) maximum = Math.max(maximum, Number(match[1]));
  }
  return "RSK-C-" + (maximum + 1);
}

function markdownList(items, render) {
  return (items ?? []).map((item, index) => render(item, index)).join("\n\n");
}

function codeFence() {
  return String.fromCharCode(96).repeat(3);
}

export function buildGitHubGeneratedContentRecord({
  id,
  post,
  payload,
  disposition,
  reviewAudit,
  evidence = [],
  generationModel,
  reviewerModel,
  createdAt = new Date().toISOString(),
  shadow = false
}) {
  if (!/^RSK-C-[0-9]+$/.test(String(id ?? ""))) throw new Error("A stable RSK-C content ID is required.");
  if (!post || typeof post !== "object" || !post.research) throw new Error("Generated post and its research object are required.");
  if (!disposition || typeof disposition.editorialStatus !== "string" || typeof disposition.publicationStatus !== "string") {
    throw new Error("A complete editorial/publication disposition is required.");
  }
  if (!reviewAudit || typeof reviewAudit !== "object") throw new Error("Independent reviewer audit is required.");
  if (!Number.isFinite(Date.parse(createdAt))) throw new Error("createdAt must be a valid ISO timestamp.");
  const format = payload?.format === "single_image" ? "تک‌تصویری" : "اسلایدی";
  const validatedPayload = format === "تک‌تصویری" ? validateSingleImagePayload(payload) : validateCarouselPayload(payload);
  const postId = validatedPayload.postId;
  const title = (shadow ? "[SHADOW] " : "") + "[" + postId + "] " + post.title;
  const notes = (shadow ? "SHADOW_NO_PUBLISH; " : "")
    + "OpenRouter=" + (generationModel || "unknown")
    + "; reviewer=" + (reviewerModel || "unknown")
    + "; decision=" + (reviewAudit.decision || "unknown")
    + ". " + String(reviewAudit.summary || "")
    + " Issues: " + (reviewAudit.issues || []).map(item => "[" + item.severity + "] " + item.description).join(" | ").slice(0, 700);
  const sections = [
    "# " + title,
    "",
    shadow
      ? "پایلوت سایه‌ای: این محتوا فقط برای آزمون مسیر کنترل کیفیت ساخته شده است؛ وضعیت آن عمداً غیرقابل‌انتشار است و نباید منتشر شود."
      : "تولید خودکار با مدل رایگان OpenRouter؛ ارزیابی ماشینی است و جایگزین راستی‌آزمایی انسانی تخصصی برای ادعاهای حساس نیست.",
    "",
    "## خلاصه پژوهش",
    post.research.research_summary || "",
    "",
    "## ادعاهای کلیدی",
    markdownList(post.research.claims, item => "- " + item.id + ": " + item.claim),
    "",
    "## منابع",
    markdownList(post.research.sources, (item, index) => (index + 1) + ". " + item.title + " — " + (item.verified_url || item.url) + " | " + (item.claims_supported || []).join(", ")),
    "",
    "## شواهد بازیابی‌شده",
    markdownList(evidence, (item, index) => (index + 1) + ". " + (item.evidence_type === "academic_abstract" ? "چکیدهٔ مقاله از Crossref/OpenAlex (API HTTP " + item.status + ")" : "متن صفحه (HTTP " + item.status + ")") + " — " + item.url + "\n\n" + String(item.excerpt || "").slice(0, 900)),
    "",
    "## توضیح‌های رقیب و محدودیت‌ها",
    markdownList([...(post.research.counterpoints || []), ...(post.research.limitations || [])], item => "- " + item),
    "",
    "## بازبینی مستقل",
    String(reviewAudit.decision || "") + ": " + String(reviewAudit.summary || "") + "\n\n" + (reviewAudit.issues || []).map(item => "[" + item.severity + "] " + item.description).join("\n"),
    "",
    "## ارزیابی تک‌تک ادعاها",
    markdownList(reviewAudit.claimAssessments || [], item => item.claim_id + " — " + item.verdict + "\n\nمنابع: " + (item.source_titles || []).join(" | ") + "\n\nاسلایدها: " + ((item.slide_numbers || []).join(", ") || "ذکر نشده") + "\n\n" + item.rationale),
    "",
    "## Renderer payload",
    "",
    codeFence() + "json",
    JSON.stringify(validatedPayload, null, 2),
    codeFence()
  ];
  return {
    id,
    title,
    createdAt,
    editorialStatus: disposition.editorialStatus,
    publicationStatus: disposition.publicationStatus,
    format,
    contentPillar: post.category ?? null,
    goal: post.goal ?? null,
    priority: "بالا",
    scheduledAt: null,
    publishedAt: null,
    mediaId: null,
    permalink: null,
    publishRunId: null,
    notes,
    researchIds: [],
    bodyMarkdown: sections.join("\n"),
    rendererPayload: validatedPayload,
    research: post.research,
    reviewAudit,
    verifiedEvidence: evidence,
    generationModel: generationModel || null,
    reviewerModel: reviewerModel || null,
    source: { system: "github", path: "data/content-records.json" }
  };
}
