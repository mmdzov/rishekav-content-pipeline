export function resolveGenerationDisposition({passed, shadow = false} = {}) {
  if (shadow) {
    return Object.freeze({
      editorialStatus: "نیازمند بازنگری",
      publicationStatus: "نیازمند بررسی",
      ready: false,
      shadow: true
    });
  }

  return Object.freeze({
    editorialStatus: passed ? "در حال تولید" : "نیازمند بازنگری",
    publicationStatus: passed ? "آماده" : "نیازمند بررسی",
    ready: Boolean(passed),
    shadow: false
  });
}
