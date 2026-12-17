export function buildGenerationQueueFilter() {
  return {
    and: [
      { property: "وضعیت", status: { equals: "در حال تولید" } },
      { property: "وضعیت انتشار", select: { equals: "آماده" } },
      {
        or: [
          { property: "قالب", select: { equals: "اسلایدی" } },
          { property: "قالب", select: { equals: "تک‌تصویری" } }
        ]
      },
      { property: "شناسه رسانه", rich_text: { is_empty: true } },
      { property: "لینک انتشار", url: { is_empty: true } }
    ]
  };
}
