import fs from "node:fs/promises";
import path from "node:path";
import { validateJpegBuffer, validateSlideCount } from "./render-output-contract.mjs";

const dirIndex = process.argv.indexOf("--dir");
const outDir = path.resolve(dirIndex >= 0 ? process.argv[dirIndex + 1] : "dist");
const files = (await fs.readdir(outDir)).filter((name) => /^slide-\d{2}\.jpg$/.test(name)).sort();

validateSlideCount(files);

const results = [];
for (const file of files) {
  const fullPath = path.join(outDir, file);
  const buffer = await fs.readFile(fullPath);
  results.push(validateJpegBuffer(buffer, { file }));
}
const report = { passed: true, slideCount: results.length, slides: results };
await fs.writeFile(path.join(outDir, "qa-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
