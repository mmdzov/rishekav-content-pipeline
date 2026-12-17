export function buildPublishQueueFilter(now = new Date()) {
  const current = now instanceof Date ? now : new Date(now);
  if (!Number.isFinite(current.getTime())) throw new RangeError("Publisher queue filter requires a valid current time.");
  return {
    and: [
      { property: "وضعیت", status: { equals: "آماده انتشار" } },
      { property: "وضعیت انتشار", select: { equals: "آماده" } },
      { property: "شناسه رسانه", rich_text: { is_empty: true } },
      { property: "لینک انتشار", url: { is_empty: true } },
      {
        or: [
          { property: "تاریخ انتشار", date: { is_empty: true } },
          { property: "تاریخ انتشار", date: { on_or_before: current.toISOString() } }
        ]
      }
    ]
  };
}
