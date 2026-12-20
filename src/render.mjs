import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { validateCarouselPayload } from "./content-guards.mjs";
import { applyAutomaticLayoutRepair, hasLayoutFailures } from "./layout-repair.mjs";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

// Layout overflow is repaired deterministically before the hard QA gate is evaluated.
// Regression coverage confirms retries happen before irrecoverable overflow is rejected.
const inputPath = path.resolve(arg("--input", "fixtures/post-01.json"));
const outDir = path.resolve(arg("--out", "dist"));
const post = JSON.parse(await fs.readFile(inputPath, "utf8"));

validateCarouselPayload(post);

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

const htmlPath = path.join(__dirname, "template.html");
const cssPath = path.join(__dirname, "styles.css");
const fontCssPaths = [
  require.resolve("@fontsource-variable/estedad/wght.css"),
  require.resolve("@fontsource/vazirmatn/400.css"),
  require.resolve("@fontsource/vazirmatn/500.css"),
  require.resolve("@fontsource/vazirmatn/700.css")
];

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({
    viewport: { width: 1080, height: 1350 },
    deviceScaleFactor: 1
  });
  await page.goto(pathToFileURL(htmlPath).href);
  await page.addStyleTag({ path: cssPath });

  await page.evaluate(async (hrefs) => {
    await Promise.all(hrefs.map((href) => new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      link.onload = resolve;
      link.onerror = () => reject(new Error(`Failed to load font stylesheet: ${href}`));
      document.head.appendChild(link);
    })));
  }, fontCssPaths.map((fontCssPath) => pathToFileURL(fontCssPath).href));

  const fontsLoaded = await page.evaluate(async () => {
    const [estedadFaces, vazirmatnFaces] = await Promise.all([
      document.fonts.load('700 68px "Estedad Variable"', "ریشه‌کاو"),
      document.fonts.load('400 32px "Vazirmatn"', "متن فارسی")
    ]);
    await document.fonts.ready;
    return estedadFaces.length > 0 &&
      vazirmatnFaces.length > 0 &&
      document.fonts.check('700 68px "Estedad Variable"') &&
      document.fonts.check('400 32px "Vazirmatn"');
  });
  if (!fontsLoaded) {
    throw new Error("Estedad or Vazirmatn did not load; refusing to render with a fallback font.");
  }

  const allLayoutRepairs = [];
for (let i = 0; i < post.slides.length; i++) {
    const slide = post.slides[i];
    await page.evaluate(({ slide, index, total }) => {
      const canvas = document.querySelector("#canvas");
      canvas.className = `canvas ${slide.type === "cover" ? "cover" : "content-slide"}`;
      document.querySelector("#eyebrow").textContent = slide.eyebrow || "";
      document.querySelector("#title").textContent = slide.title;
      document.querySelector("#body").textContent = slide.body || "";
      // A repair is slide-local: never carry compacted inline styles into the next slide.
      for (const selector of [".content", "#title", "#body", "#visual"]) {
        document.querySelector(selector).removeAttribute("style");
      }
      document.querySelector("#counter").textContent = `${index + 1} / ${total}`;

      const root = document.querySelector("#visual");
      root.className = "visual";
      root.replaceChildren();
      const makeText = (tag, className, value) => {
        const node = document.createElement(tag);
        node.className = className;
        node.textContent = value || "";
        return node;
      };
      const makeCard = (item) => {
        const card = document.createElement("div");
        card.className = "visual-card";
        if (item.value) card.appendChild(makeText("div", "visual-value", item.value));
        if (item.title) card.appendChild(makeText("div", "visual-title", item.title));
        if (item.label) card.appendChild(makeText("div", "visual-label", item.label));
        if (item.detail) card.appendChild(makeText("div", "visual-detail", item.detail));
        return card;
      };

      const visual = slide.visual;
      if (!visual) return;

      if (visual.type === "flow") {
        root.classList.add("visual-flow");
        const vertical = visual.direction === "vertical";
        if (vertical) root.classList.add("visual-flow-vertical");
        (visual.items || []).forEach((item, itemIndex) => {
          root.appendChild(makeCard(item));
          if (itemIndex < visual.items.length - 1) {
            root.appendChild(makeText("span", "visual-arrow", vertical ? "↓" : "←"));
          }
        });
      } else if (visual.type === "metric") {
        root.classList.add("visual-grid", "visual-metric");
        if (visual.label) root.appendChild(makeText("div", "visual-metric-caption", visual.label));
        (visual.items || []).forEach((item) => root.appendChild(makeCard(item)));
      } else if (visual.type === "grid") {
        root.classList.add("visual-grid");
        (visual.items || []).forEach((item) => root.appendChild(makeCard(item)));
      } else if (visual.type === "network") {
        root.classList.add("visual-network");
        const grid = document.createElement("div");
        grid.className = "visual-grid";
        (visual.items || []).forEach((item) => grid.appendChild(makeCard(item)));
        root.appendChild(grid);
        root.appendChild(makeText("div", "visual-network-arrow", "↓"));
        root.appendChild(makeCard({ title: visual.result || "" }));
        root.lastElementChild.classList.add("visual-network-result");
      } else if (visual.type === "numbered") {
        root.classList.add("visual-numbered");
        (visual.items || []).forEach((item, itemIndex) => {
          const step = document.createElement("div");
          step.className = "visual-step";
          step.appendChild(makeText("div", "visual-step-number", String(itemIndex + 1)));
          step.appendChild(makeText("div", "visual-step-label", item));
          root.appendChild(step);
        });
      }
    }, { slide, index: i, total: post.slides.length });

    await page.evaluate(() => document.fonts.ready);
    let layout = await page.evaluate(() => {
      const canvas = document.querySelector("#canvas");
      const content = document.querySelector(".content");
      const topline = document.querySelector(".topline");
      const footer = document.querySelector("footer");
      const title = document.querySelector("#title");
      const body = document.querySelector("#body");
      const visual = document.querySelector("#visual");
      const canvasRect = canvas.getBoundingClientRect();
      const c = content.getBoundingClientRect();
      const top = topline.getBoundingClientRect();
      const f = footer.getBoundingClientRect();
      const t = title.getBoundingClientRect();
      const b = body.getBoundingClientRect();
      const v = visual.getBoundingClientRect();
      const contentBottomLimit = f.top - 8;
      const canvasBottomLimit = canvasRect.bottom - (Number.parseFloat(getComputedStyle(canvas).paddingBottom) || 0);
      return {
        canvasWidth: canvas.clientWidth,
        canvasHeight: canvas.clientHeight,
        contentOverflow: content.scrollHeight > content.clientHeight + 3,
        horizontalOverflow: title.scrollWidth > title.clientWidth + 3 || body.scrollWidth > body.clientWidth + 3,
        visualHorizontalOverflow: !visual.matches(":empty") && (visual.scrollWidth > visual.clientWidth + 3 || v.left < c.left - 2 || v.right > c.right + 2),
        toplineOverflow: topline.scrollWidth > topline.clientWidth + 3,
        footerOverflow: footer.scrollWidth > footer.clientWidth + 3,
        belowContent: Math.max(b.bottom, v.bottom) > c.bottom + 2,
        visualOutsideFooter: !visual.matches(":empty") && v.bottom > contentBottomLimit + 2,
        titleOutside: t.top < c.top - 2 || t.bottom > c.bottom + 2,
        bodyOutside: b.top < c.top - 2 || b.bottom > contentBottomLimit + 2,
        contentOverlapsTopline: c.top < top.bottom - 2,
        footerMissing: f.height < 30,
        footerOutsideCanvas: f.bottom > canvasBottomLimit + 2 || f.top < top.bottom
      };
    });
    const layoutRepairs = [];
    for (let attempt = 1; hasLayoutFailures(layout) && attempt <= 4; attempt++) {
      const repair = await applyAutomaticLayoutRepair(page, attempt);
      layoutRepairs.push(repair);
      console.warn(`Automatic layout repair ${attempt}/4 on slide ${i + 1}: ${repair}`);
      await page.evaluate(() => document.fonts.ready);
      layout = await page.evaluate(() => {
        const canvas = document.querySelector("#canvas");
        const content = document.querySelector(".content");
        const topline = document.querySelector(".topline");
        const footer = document.querySelector("footer");
        const title = document.querySelector("#title");
        const body = document.querySelector("#body");
        const visual = document.querySelector("#visual");
        const canvasRect = canvas.getBoundingClientRect();
        const c = content.getBoundingClientRect();
        const top = topline.getBoundingClientRect();
        const f = footer.getBoundingClientRect();
        const t = title.getBoundingClientRect();
        const b = body.getBoundingClientRect();
        const v = visual.getBoundingClientRect();
        const contentBottomLimit = f.top - 8;
        const canvasBottomLimit = canvasRect.bottom - (Number.parseFloat(getComputedStyle(canvas).paddingBottom) || 0);
        return {
          canvasWidth: canvas.clientWidth,
          canvasHeight: canvas.clientHeight,
          contentOverflow: content.scrollHeight > content.clientHeight + 3,
          horizontalOverflow: title.scrollWidth > title.clientWidth + 3 || body.scrollWidth > body.clientWidth + 3,
          visualHorizontalOverflow: !visual.matches(":empty") && (visual.scrollWidth > visual.clientWidth + 3 || v.left < c.left - 2 || v.right > c.right + 2),
          toplineOverflow: topline.scrollWidth > topline.clientWidth + 3,
          footerOverflow: footer.scrollWidth > footer.clientWidth + 3,
          belowContent: Math.max(b.bottom, v.bottom) > c.bottom + 2,
          visualOutsideFooter: !visual.matches(":empty") && getComputedStyle(visual).display !== "none" && v.bottom > contentBottomLimit + 2,
          titleOutside: t.top < c.top - 2 || t.bottom > c.bottom + 2,
          bodyOutside: b.top < c.top - 2 || b.bottom > contentBottomLimit + 2,
          contentOverlapsTopline: c.top < top.bottom - 2,
          footerMissing: f.height < 30,
          footerOutsideCanvas: f.bottom > canvasBottomLimit + 2 || f.top < top.bottom
        };
      });
    }
    if (hasLayoutFailures(layout)) {
      throw new Error(`Layout QA failed after four automatic repairs on slide ${i + 1}: ${JSON.stringify(layout)}`);
    }

    const filename = `slide-${String(i + 1).padStart(2, "0")}.jpg`;
    if (layoutRepairs.length) allLayoutRepairs.push({ slide: i + 1, repairs: layoutRepairs });
    const buffer = await page.locator("#canvas").screenshot({
      path: path.join(outDir, filename),
      type: "jpeg",
      quality: 92,
      animations: "disabled"
    });
    if (buffer.length > 8 * 1024 * 1024) {
      throw new Error(`${filename} exceeds the 8 MB per-image limit.`);
    }
  }

  const report = {
    postId: post.postId || null,
    title: post.title || null,
    slideCount: post.slides.length,
    width: 1080,
    height: 1350,
    format: "jpeg",
    fonts: ["Estedad Variable", "Vazirmatn"],
    renderedAt: new Date().toISOString(),
    automaticLayoutRepair: { enabled: true, maxAttemptsPerSlide: 4 },
    layoutRepairs: allLayoutRepairs,
    files: (await fs.readdir(outDir)).filter((name) => name.endsWith(".jpg")).sort()
  };
  await fs.writeFile(path.join(outDir, "render-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
