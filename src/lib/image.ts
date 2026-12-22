export const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
export const imageTypes = ["image/png", "image/jpeg", "image/webp"] as const;
export type ImageInput = { mimeType: string; data: string };

function crc32(bytes: Buffer, start: number, end: number) {
  let crc = 0xffffffff;
  for (let offset = start; offset < end; offset += 1) {
    crc ^= bytes[offset];
    for (let bit = 0; bit < 8; bit += 1) {
      crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
    }
  }
  return (crc ^ 0xffffffff) >>> 0;
}

function validPng(bytes: Buffer) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (bytes.length < 45 || !bytes.subarray(0, 8).equals(signature))
    return false;
  let offset = 8;
  let sawHeader = false;
  let sawImageData = false;
  let sawEnd = false;
  while (offset + 12 <= bytes.length) {
    const size = bytes.readUInt32BE(offset);
    const dataStart = offset + 8;
    const crcOffset = dataStart + size;
    if (size > MAX_IMAGE_BYTES || crcOffset + 4 > bytes.length) return false;
    const type = bytes.toString("ascii", offset + 4, offset + 8);
    if (bytes.readUInt32BE(crcOffset) !== crc32(bytes, offset + 4, crcOffset))
      return false;
    if (!sawHeader && (type !== "IHDR" || size !== 13)) return false;
    if (type === "IHDR") {
      const width = bytes.readUInt32BE(dataStart);
      const height = bytes.readUInt32BE(dataStart + 4);
      if (
        !width ||
        !height ||
        width > 8192 ||
        height > 8192 ||
        width * height > 20_000_000
      ) {
        return false;
      }
      sawHeader = true;
    }
    if (type === "IDAT") sawImageData = true;
    if (type === "IEND") {
      if (size !== 0) return false;
      sawEnd = true;
      offset = crcOffset + 4;
      break;
    }
    offset = crcOffset + 4;
  }
  return sawHeader && sawImageData && sawEnd && offset === bytes.length;
}

function validJpeg(bytes: Buffer) {
  if (bytes.length < 16 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return false;
  if (bytes[bytes.length - 2] !== 0xff || bytes[bytes.length - 1] !== 0xd9)
    return false;
  let offset = 2;
  let sawFrame = false;
  let sawScan = false;
  while (offset < bytes.length - 2) {
    if (bytes[offset] !== 0xff) return false;
    while (bytes[offset] === 0xff) offset += 1;
    const marker = bytes[offset++];
    if (marker === 0xd9) break;
    if (
      marker === 0xd8 ||
      marker === 0x01 ||
      (marker >= 0xd0 && marker <= 0xd7)
    )
      continue;
    if (offset + 2 > bytes.length) return false;
    const length = bytes.readUInt16BE(offset);
    if (length < 2 || offset + length > bytes.length) return false;
    if (
      [
        0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce,
        0xcf,
      ].includes(marker)
    ) {
      const height = bytes.readUInt16BE(offset + 3);
      const width = bytes.readUInt16BE(offset + 5);
      if (
        !width ||
        !height ||
        width > 8192 ||
        height > 8192 ||
        width * height > 20_000_000
      )
        return false;
      sawFrame = true;
    }
    if (marker === 0xda) {
      sawScan = sawFrame;
      break;
    }
    offset += length;
  }
  return sawFrame && sawScan;
}

function validWebp(bytes: Buffer) {
  if (
    bytes.length < 30 ||
    bytes.toString("ascii", 0, 4) !== "RIFF" ||
    bytes.toString("ascii", 8, 12) !== "WEBP" ||
    bytes.readUInt32LE(4) + 8 !== bytes.length
  ) {
    return false;
  }
  let offset = 12;
  let imageChunk = false;
  while (offset + 8 <= bytes.length) {
    const type = bytes.toString("ascii", offset, offset + 4);
    const size = bytes.readUInt32LE(offset + 4);
    const end = offset + 8 + size;
    if (end > bytes.length) return false;
    if (type === "VP8 " || type === "VP8L" || type === "ANMF") {
      if (size < 5) return false;
      imageChunk = true;
    }
    offset = end + (size % 2);
  }
  return imageChunk && offset === bytes.length;
}

export function validateImage(image: unknown): image is ImageInput {
  if (!image || typeof image !== "object") return false;
  const { mimeType, data } = image as Partial<ImageInput>;
  if (
    typeof mimeType !== "string" ||
    !imageTypes.includes(mimeType as (typeof imageTypes)[number]) ||
    typeof data !== "string" ||
    data.length < 16 ||
    data.length > Math.ceil((MAX_IMAGE_BYTES * 4) / 3) + 4 ||
    !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(
      data,
    )
  ) {
    return false;
  }
  const bytes = Buffer.from(data, "base64");
  if (!bytes.length || bytes.length > MAX_IMAGE_BYTES) return false;
  if (mimeType === "image/png") return validPng(bytes);
  if (mimeType === "image/jpeg") return validJpeg(bytes);
  return validWebp(bytes);
}
