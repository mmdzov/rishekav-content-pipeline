export const MAX_JPEG_BYTES = 8 * 1024 * 1024;
export const REQUIRED_WIDTH = 1080;
export const REQUIRED_HEIGHT = 1350;

export function jpegDimensions(buffer) {
  if (!Buffer.isBuffer(buffer) || buffer[0] !== 0xff || buffer[1] !== 0xd8) {
    throw new Error("Not a JPEG file.");
  }
  let offset = 2;
  while (offset < buffer.length) {
    if (buffer[offset] !== 0xff) { offset++; continue; }
    while (buffer[offset] === 0xff) offset++;
    const marker = buffer[offset++];
    if (marker === 0xd9 || marker === 0xda) break;
    if (offset + 1 >= buffer.length) break;
    const length = buffer.readUInt16BE(offset);
    if ([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)) {
      if (offset + 6 >= buffer.length) break;
      return { height: buffer.readUInt16BE(offset + 3), width: buffer.readUInt16BE(offset + 5) };
    }
    if (length < 2) break;
    offset += length;
  }
  throw new Error("Could not read JPEG dimensions.");
}

export function validateJpegBuffer(buffer, {
  file = "image.jpg",
  maxBytes = MAX_JPEG_BYTES,
  width = REQUIRED_WIDTH,
  height = REQUIRED_HEIGHT
} = {}) {
  if (!Buffer.isBuffer(buffer)) throw new TypeError("JPEG input must be a Buffer.");
  if (buffer.length > maxBytes) throw new Error(`${file} exceeds Instagram's 8 MB per-image limit.`);
  const dimensions = jpegDimensions(buffer);
  if (dimensions.width !== width || dimensions.height !== height) {
    throw new Error(`${file} has unexpected dimensions: ${dimensions.width}×${dimensions.height}`);
  }
  return { file, bytes: buffer.length, ...dimensions };
}

export function validateSlideCount(files) {
  if (!Array.isArray(files)) throw new TypeError("Slide inventory must be an array.");
  if (files.length < 6 || files.length > 12) {
    throw new Error(`Expected 6–12 JPEG slides; found ${files.length}.`);
  }
  return files.length;
}
