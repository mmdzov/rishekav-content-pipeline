import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createRequire } from "node:module";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);

function arg(name, fallback) {
  const index = process.argv.indexOf(name);
  return index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : fallback;
}

const inputPath = path.resolve(arg("--input", "fixtures/post-01.json"));
const outDir = path.resolve(arg("--out", "dist"));
const post = JSON.parse(await fs.readFile(inputPath, "utf8"));

if (!Array.isArray(post.slides) || post.slides.length < 2 || post.slides.length > 10) {
  throw new Error("A carousel must contain between 2 and 10 slides.");
}
for (const [index, slide] of post.slides.entries()) {
  if (!slide.title || typeof slide.title !== "string") {
    throw new Error(`Slide ${index + 1} is missing a title.`);
  }
}

await fs.rm(outDir, { recursive: true, force: true });
await fs.mkdir(outDir, { recursive: true });

const htmlPath = path.join(__dirname, "template.html");
const cssPath = path.join(__dirname, "styles.css");
const fontCssPaths = [
  require.resolve("@fontsource/vazirmatn/400.css"),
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

  for (const fontCssPath of fontCssPaths) {
    await page.evaluate((href) => {
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = href;
      document.head.appendChild(link);
    }, pathToFileURL(fontCssPath).href);
  }

  await page.evaluate(() => document.fonts.ready);
  const fontLoaded = await page.evaluate(() => document.fonts.check('700 68px "Vazirmatn"'));
  if (!fontLoaded) throw new Error("Vazirmatn font did not load; refusing to render with a fallback font.");

  for (let i = 0; i < post.slides.length; i++) {
    const slide = post.slides[i];
    await page.evaluate(({ slide, index, total }) => {
      const canvas = document.querySelector("#canvas");
      canvas.className = `canvas ${slide.type === "cover" ? "cover" : "content-slide"}`;
      document.querySelector("#eyebrow").textContent = slide.eyebrow || "";
      document.querySelector("#title").textContent = slide.title;
      document.querySelector("#body").textContent = slide.body || "";
      document.querySelector("#counter").textContent = `${index + 1} / ${total}`;
    }, { slide, index: i, total: post.slides.length });

    await page.evaluate(() => document.fonts.ready);
    const layout = await page.evaluate(() => {
      const canvas = document.querySelector("#canvas");
      const content = document.querySelector(".content");
      const title = document.querySelector("#title");
      const body = document.querySelector("#body");
      const c = content.getBoundingClientRect();
      const t = title.getBoundingClientRect();
      const b = body.getBoundingClientRect();
      return {
        canvasWidth: canvas.clientWidth,
        canvasHeight: canvas.clientHeight,
        contentOverflow: content.scrollHeight > content.clientHeight + 3,
        horizontalOverflow: title.scrollWidth > title.clientWidth + 3 || body.scrollWidth > body.clientWidth + 3,
        belowContent: b.bottom > c.bottom + 2,
        titleOutside: t.top < c.top - 2 || t.bottom > c.bottom + 2,
        bodyOutside: b.top < c.top - 2
      };
    });
    if (layout.canvasWidth !== 1080 || layout.canvasHeight !== 1350 ||
        layout.contentOverflow || layout.horizontalOverflow ||
        layout.belowContent || layout.titleOutside || layout.bodyOutside) {
      throw new Error(`Layout QA failed on slide ${i + 1}: ${JSON.stringify(layout)}`);
    }

    const filename = `slide-${String(i + 1).padStart(2, "0")}.jpg`;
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
    font: "Vazirmatn",
    renderedAt: new Date().toISOString(),
    files: (await fs.readdir(outDir)).filter((name) => name.endsWith(".jpg")).sort()
  };
  await fs.writeFile(path.join(outDir, "render-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
