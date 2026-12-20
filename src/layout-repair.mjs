// Deterministic repair ladder: keep the copy intact and re-run layout QA after each step.
const REPAIR_STEPS = [
  {
    name: "compact-spacing-and-type",
    styles: {
      ".content": { paddingTop: "54px", paddingBottom: "12px" },
      "#title": { fontSize: "54px", lineHeight: "1.25", marginBottom: "16px" },
      "#body": { fontSize: "28px", lineHeight: "1.55" },
      "#visual": { marginTop: "24px" },
      ".visual-card": { minHeight: "88px", padding: "14px 16px" },
      ".visual-flow-vertical .visual-card": { minHeight: "88px" },
      ".visual-value, .visual-title": { fontSize: "24px", lineHeight: "1.3" },
      ".visual-detail, .visual-label": { fontSize: "18px", lineHeight: "1.4" },
      ".visual-flow": { gap: "10px" },
      ".visual-arrow": { fontSize: "24px" }
    }
  },
  {
    name: "tighten-content-layout",
    styles: {
      ".content": { paddingTop: "28px", paddingBottom: "8px" },
      "#title": { fontSize: "49px", lineHeight: "1.2", marginBottom: "12px" },
      "#body": { fontSize: "25px", lineHeight: "1.48" },
      "#visual": { marginTop: "16px" },
      ".visual-card": { minHeight: "70px", padding: "12px" },
      ".visual-flow-vertical .visual-card": { minHeight: "70px" },
      ".visual-value, .visual-title": { fontSize: "20px", lineHeight: "1.25" },
      ".visual-detail, .visual-label": { fontSize: "16px", lineHeight: "1.35" },
      ".visual-flow": { gap: "8px" },
      ".visual-arrow": { fontSize: "22px" }
    }
  },
  {
    name: "minimum-readable-type",
    styles: {
      ".content": { paddingTop: "14px", paddingBottom: "4px" },
      "#title": { fontSize: "46px", lineHeight: "1.16", marginBottom: "10px" },
      "#body": { fontSize: "23px", lineHeight: "1.42" },
      "#visual": { marginTop: "10px" },
      ".visual-card": { minHeight: "56px", padding: "10px" },
      ".visual-flow-vertical .visual-card": { minHeight: "56px" },
      ".visual-value, .visual-title": { fontSize: "18px", lineHeight: "1.2" },
      ".visual-detail, .visual-label": { fontSize: "14px", lineHeight: "1.3" },
      ".visual-flow": { gap: "6px" },
      ".visual-arrow": { fontSize: "20px" }
    }
  },
  {
    name: "preserve-copy-remove-decorative-visual",
    styles: {
      ".content": { paddingTop: "8px", paddingBottom: "0" },
      "#title": { fontSize: "42px", lineHeight: "1.12", marginBottom: "8px" },
      "#body": { fontSize: "22px", lineHeight: "1.38" },
      "#visual": { display: "none", marginTop: "0" }
    }
  }
];

export function hasLayoutFailures(layout) {
  return !layout ||
    layout.canvasWidth !== 1080 ||
    layout.canvasHeight !== 1350 ||
    layout.contentOverflow ||
    layout.horizontalOverflow ||
    layout.visualHorizontalOverflow ||
    layout.toplineOverflow ||
    layout.footerOverflow ||
    layout.belowContent ||
    layout.visualOutsideFooter ||
    layout.titleOutside ||
    layout.bodyOutside ||
    layout.contentOverlapsTopline ||
    layout.footerMissing ||
    layout.footerOutsideCanvas;
}

export async function applyAutomaticLayoutRepair(page, attempt) {
  const step = REPAIR_STEPS[attempt - 1];
  if (!step) throw new Error("No automatic layout repair step exists for attempt " + attempt + ".");
  await page.evaluate((styles) => {
    for (const [selector, declarations] of Object.entries(styles)) {
      document.querySelectorAll(selector).forEach((element) => {
        for (const [property, value] of Object.entries(declarations)) {
          element.style.setProperty(property.replace(/[A-Z]/g, (letter) => "-" + letter.toLowerCase()), value, "important");
        }
      });
    }
  }, step.styles);
  return step.name;
}
