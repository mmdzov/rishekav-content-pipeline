import test from "node:test";
import assert from "node:assert/strict";
import {
  jpegDimensions,
  validateJpegBuffer,
  validateSlideCount,
  MAX_JPEG_BYTES
} from "../src/render-output-contract.mjs";

function jpegHeader(width = 1080, height = 1350) {
  return Buffer.from([
    0xff, 0xd8,       // SOI
    0xff, 0xc0,       // SOF0
    0x00, 0x11,       // segment length
    0x08,
    (height >> 8) & 0xff, height & 0xff,
    (width >> 8) & 0xff, width & 0xff,
    0x03, 0x01, 0x11, 0x00, 0x02, 0x11, 0x00, 0x03, 0x11, 0x00
  ]);
}

test("reads the required 1080×1350 JPEG dimensions", () => {
  const buffer = jpegHeader();
  assert.deepEqual(jpegDimensions(buffer), { width: 1080, height: 1350 });
  assert.deepEqual(validateJpegBuffer(buffer, { file: "slide-01.jpg" }), {
    file: "slide-01.jpg",
    bytes: buffer.length,
    width: 1080,
    height: 1350
  });
});

test("rejects non-JPEG and truncated JPEG data", () => {
  assert.throws(() => jpegDimensions(Buffer.from("not an image")), /Not a JPEG/);
  assert.throws(() => jpegDimensions(Buffer.from([0xff, 0xd8, 0xff, 0xc0, 0x00])), /Could not read JPEG dimensions/);
});

test("rejects wrong image dimensions", () => {
  assert.throws(
    () => validateJpegBuffer(jpegHeader(720, 1280), { file: "slide-02.jpg" }),
    /unexpected dimensions: 720×1280/
  );
});

test("rejects an image over the 8 MB ceiling before dimension inspection", () => {
  const valid = jpegHeader();
  const oversized = Buffer.concat([valid, Buffer.alloc(MAX_JPEG_BYTES + 1 - valid.length)]);
  assert.throws(
    () => validateJpegBuffer(oversized, { file: "slide-03.jpg" }),
    /exceeds Instagram's 8 MB per-image limit/
  );
});

test("accepts slide-count boundaries and rejects one below or above", () => {
  assert.equal(validateSlideCount(Array.from({ length: 6 }, (_, i) => String(i))), 6);
  assert.equal(validateSlideCount(Array.from({ length: 12 }, (_, i) => String(i))), 12);
  assert.throws(() => validateSlideCount(Array.from({ length: 5 }, (_, i) => String(i))), /found 5/);
  assert.throws(() => validateSlideCount(Array.from({ length: 13 }, (_, i) => String(i))), /found 13/);
});

test("rejects a malformed slide inventory", () => {
  assert.throws(() => validateSlideCount(null), /must be an array/);
});
