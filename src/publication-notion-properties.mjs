export function buildPublicationNotionProperties(publicationStatus, extras = {}) {
  const properties = {
    "وضعیت انتشار": { select: { name: publicationStatus } },
    ...extras
  };

  // Editorial lifecycle must close only after Instagram publication is confirmed.
  // Intermediate/uncertain states must not imply that the content is published.
  if (publicationStatus === "منتشرشده") {
    properties["وضعیت"] = { status: { name: "منتشرشده" } };
  }

  return properties;
}
