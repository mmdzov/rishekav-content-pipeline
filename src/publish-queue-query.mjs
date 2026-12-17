export function buildPublishQueueFilter() {
  return {
    and: [
      { property: "وضعیت", status: { equals: "آماده انتشار" } },
      { property: "وضعیت انتشار", select: { equals: "آماده" } },
      { property: "شناسه رسانه", rich_text: { is_empty: true } },
      { property: "لینک انتشار", url: { is_empty: true } }
    ]
  };
}
