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
    if (offset + 2 > buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      return { height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    offset += length;
  }
  throw new Error("Could not read JPEG dimensions.");
}
const index = process.argv.indexOf("--dir");
const dir = path.resolve(index >= 0 && process.argv[index + 1] ? process.argv[index + 1] : "dist-single");
const report = JSON.parse(await fs.readFile(path.join(dir, "render-report.json"), "utf8"));
if (report.format !== "single_image" || report.file !== "image.jpg") throw new Error("Render report does not describe a single-image post.");
const file = path.join(dir, "image.jpg");
const buffer = await fs.readFile(file);
if (buffer.length === 0 || buffer.length > 8 * 1024 * 1024) throw new Error("JPEG must be non-empty and no larger than 8 MB.");
const dimensions = jpegDimensions(buffer);
if (dimensions.width !== 1080 || dimensions.height !== 1350) throw new Error("Unexpected image dimensions: " + dimensions.width + "×" + dimensions.height);
if (report.width !== dimensions.width || report.height !== dimensions.height || report.bytes !== buffer.length) throw new Error("Render report does not match the generated JPEG.");
const qa = { passed: true, format: "single_image", imageCount: 1, file: "image.jpg", bytes: buffer.length, ...dimensions };
await fs.writeFile(path.join(dir, "qa-report.json"), JSON.stringify(qa, null, 2));
console.log(JSON.stringify(qa, null, 2));
