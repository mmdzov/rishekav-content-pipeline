import fs from "node:fs/promises";
import path from "node:path";
import { buildSingleImagePayload } from "./single-image-generation.mjs";
import { validateSingleImagePayload } from "./single-image-contract.mjs";

const input = path.resolve(process.argv[2] || "fixtures/single-image-source-argument.json");
const output = path.resolve(process.argv[3] || "/tmp/rishekav-single-image-payload.json");
const source = JSON.parse(await fs.readFile(input, "utf8"));
const payload = validateSingleImagePayload(buildSingleImagePayload(source));
await fs.writeFile(output, JSON.stringify(payload, null, 2) + "\n");
console.log(JSON.stringify({
  passed: true,
  stage: "builder-to-renderer-fixture",
  postId: payload.postId,
  format: payload.format,
  headline: payload.image.headline,
  bodyLength: payload.image.body.length,
  output
}, null, 2));
