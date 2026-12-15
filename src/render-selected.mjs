import fs from "node:fs/promises";
function arg(name, fallback) { const i = process.argv.indexOf(name); return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : fallback; }
const payload = JSON.parse(await fs.readFile(arg("--input", "fixtures/post-01.json"), "utf8"));
if (payload?.format === "single_image") await import("./render-single-image.mjs");
else await import("./render.mjs");
