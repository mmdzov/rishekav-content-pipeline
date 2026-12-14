import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(process.argv[process.argv.indexOf("--dir") + 1] || "dist");
const files = (await fs.readdir(outDir)).filter((name) => /^slide-\d{2}\.jpg$/.test(name)).sort();

if (files.length < 2 || files.length > 10) {
  throw new Error(`Expected 2–10 JPEG slides; found ${files.length}.`);
}

const browser = await chromium.launch({ headless: true });
try {
  const page = await browser.newPage();
  const results = [];
  for (const file of files) {
    const fullPath = path.join(outDir, file);
    const stat = await fs.stat(fullPath);
    if (stat.size > 8 * 1024 * 1024) {
      throw new Error(`${file} exceeds Instagram's 8 MB per-image limit.`);
    }
    await page.goto("file://" + fullPath);
    const dimensions = await page.evaluate(async () => {
      const img = new Image();
      img.src = location.href;
      await img.decode();
      return { width: img.naturalWidth, height: img.naturalHeight };
    });
    if (dimensions.width !== 1080 || dimensions.height !== 1350) {
      throw new Error(`${file} has unexpected dimensions: ${dimensions.width}×${dimensions.height}`);
    }
    results.push({ file, bytes: stat.size, ...dimensions });
  }
  const report = { passed: true, slideCount: results.length, slides: results };
  await fs.writeFile(path.join(outDir, "qa-report.json"), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
} finally {
  await browser.close();
}
