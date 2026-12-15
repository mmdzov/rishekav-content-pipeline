import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";
import { validateSingleImagePayload, singleImageVisualType } from "./single-image-contract.mjs";

const root = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}
const inputPath = path.resolve(arg("--input", "fixtures/single-image-01.json"));
const outDir = path.resolve(arg("--out", "dist-single"));
const post = validateSingleImagePayload(JSON.parse(await fs.readFile(inputPath, "utf8")));
const image = post.image;
const visual = image.visual ?? { type: "statement" };
await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage({ viewport: { width: 1080, height: 1350 }, deviceScaleFactor: 1 });
  await page.goto(pathToFileURL(path.join(root, "single-image-template.html")).href);
  await page.addStyleTag({ path: path.join(root, "single-image.css") });
  const fontCss = [
    require.resolve("@fontsource-variable/estedad/wght.css"),
    require.resolve("@fontsource/vazirmatn/400.css"),
    require.resolve("@fontsource/vazirmatn/500.css"),
    require.resolve("@fontsource/vazirmatn/700.css")
  ];
  await page.evaluate(async (hrefs) => {
    await Promise.all(hrefs.map((href) => new Promise((resolve, reject) => {
      const link = document.createElement("link");
      link.rel = "stylesheet"; link.href = href;
      link.onload = resolve; link.onerror = () => reject(new Error("Font stylesheet failed: " + href));
      document.head.appendChild(link);
    })));
  }, fontCss.map((file) => pathToFileURL(file).href));
  const fontsLoaded = await page.evaluate(async () => {
    const [a, b] = await Promise.all([
      document.fonts.load('700 68px "Estedad Variable"', "ریشه‌کاو"),
      document.fonts.load('400 31px "Vazirmatn"', "متن فارسی")
    ]);
    await document.fonts.ready;
    return a.length > 0 && b.length > 0 &&
      document.fonts.check('700 68px "Estedad Variable"') &&
      document.fonts.check('400 31px "Vazirmatn"');
  });
  if (!fontsLoaded) throw new Error("Required Persian fonts did not load; refusing fallback rendering.");

  await page.evaluate(({ image, visual, type, postId }) => {
    const set = (id, value) => { document.getElementById(id).textContent = value || ""; };
    set("eyebrow", image.eyebrow);
    set("headline", image.headline);
    set("body", image.body);
    const root = document.getElementById("visual");
    root.replaceChildren();
    const node = (tag, className, value) => {
      const el = document.createElement(tag); el.className = className; el.textContent = value || ""; return el;
    };
    if (type === "quote") {
      const quote = node("div", "single-quote", "");
      quote.appendChild(node("div", "single-quote-text", visual.quote));
      if (visual.attribution) quote.appendChild(node("div", "single-attribution", visual.attribution));
      root.appendChild(quote);
    } else if (type === "metric") {
      const metric = node("div", "single-metric", "");
      metric.appendChild(node("div", "single-metric-value", visual.value));
      metric.appendChild(node("div", "single-metric-label", visual.label));
      if (visual.context) metric.appendChild(node("div", "single-metric-context", visual.context));
      root.appendChild(metric);
    } else {
      set("kicker", visual.kicker);
      const emphasis = node("div", "single-emphasis", visual.emphasis);
      root.appendChild(emphasis);
    }
    document.getElementById("canvas").dataset.postId = postId;
  }, { image, visual, type: singleImageVisualType(post), postId: post.postId });

  const layout = await page.evaluate(() => {
    const canvas = document.getElementById("canvas");
    const content = document.querySelector(".single-content");
    const footer = document.querySelector(".single-footer");
    const headline = document.getElementById("headline");
    const body = document.getElementById("body");
    const visual = document.getElementById("visual");
    const c = content.getBoundingClientRect(), f = footer.getBoundingClientRect();
    const h = headline.getBoundingClientRect(), b = body.getBoundingClientRect(), v = visual.getBoundingClientRect();
    return {
      width: canvas.clientWidth, height: canvas.clientHeight,
      contentOverflow: content.scrollHeight > content.clientHeight + 3,
      headlineOverflow: headline.scrollWidth > headline.clientWidth + 3 || h.left < c.left - 2 || h.right > c.right + 2,
      bodyOverflow: body.scrollWidth > body.clientWidth + 3 || (body.offsetHeight > 0 && b.bottom > f.top - 8),
      visualOverflow: visual.scrollWidth > visual.clientWidth + 3 || (visual.offsetHeight > 0 && v.bottom > f.top - 8),
      footerOverflow: footer.scrollWidth > footer.clientWidth + 3,
      footerMissing: f.height < 30,
      footerOutsideCanvas: f.bottom > canvas.getBoundingClientRect().bottom - 4
    };
  });
  if (layout.width !== 1080 || layout.height !== 1350 || Object.entries(layout).some(([key, value]) => key !== "width" && key !== "height" && value === true)) {
    throw new Error("Single-image layout QA failed: " + JSON.stringify(layout));
  }
  const bytes = await page.locator("#canvas").screenshot({
    path: path.join(outDir, "image.jpg"), type: "jpeg", quality: 92, animations: "disabled"
  });
  if (bytes.length > 8 * 1024 * 1024) throw new Error("image.jpg exceeds the 8 MB Instagram limit.");
  const report = {
    postId: post.postId, title: post.title, format: "single_image",
    width: 1080, height: 1350, mimeType: "image/jpeg",
    visualType: singleImageVisualType(post), altText: image.altText,
    renderedAt: new Date().toISOString(), file: "image.jpg",
    bytes: bytes.length, layout
  };
  await fs.writeFile(path.join(outDir, "render-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
