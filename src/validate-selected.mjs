import fs from "node:fs/promises";
function arg(name, fallback) { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; }
const dir = arg("--dir", "dist");
const qa = JSON.parse(await fs.readFile(dir + "/render-report.json", "utf8"));
if (qa.format === "single_image") await import("./validate-single-image.mjs");
else await import("./validate.mjs");
