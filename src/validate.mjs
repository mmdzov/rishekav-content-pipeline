import fs from "node:fs/promises";
import path from "node:path";

function jpegDimensions(buffer) {
  if (buffer[0] !== 0xff || buffer[1] !== 0xd8) throw new Error("Not a JPEG file.");
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) { offset++; continue; }
    while (buffer[offset] === 0xff) offset++;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    const length = buffer.readUInt16BE(offset);
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      return { height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    offset += length;
  }
  throw new Error("Could not read JPEG dimensions.");
}

const dirIndex = process.argv.indexOf("--dir");
const outDir = path.resolve(dirIndex >= 0 ? process.argv[dirIndex + 1] : "dist");
const files = (await fs.readdir(outDir)).filter((name) => /^slide-\d{2}\.jpg$/.test(name)).sort();

if (files.length < 2 || files.length > 10) {
  throw new Error(`Expected 2–10 JPEG slides; found ${files.length}.`);
}

const results = [];
for (const file of files) {
  const fullPath = path.join(outDir, file);
  const buffer = await fs.readFile(fullPath);
  if (buffer.length > 8 * 1024 * 1024) {
    throw new Error(`${file} exceeds Instagram's 8 MB per-image limit.`);
  }
  const dimensions = jpegDimensions(buffer);
  if (dimensions.width !== 1080 || dimensions.height !== 1350) {
    throw new Error(`${file} has unexpected dimensions: ${dimensions.width}×${dimensions.height}`);
  }
  results.push({ file, bytes: buffer.length, ...dimensions });
}
const report = { passed: true, slideCount: results.length, slides: results };
await fs.writeFile(path.join(outDir, "qa-report.json"), JSON.stringify(report, null, 2));
console.log(JSON.stringify(report, null, 2));
