const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

function createPNG(size) {
  const width = size;
  const height = size;

  const rowLength = 1 + width * 4;
  const rawData = Buffer.alloc(height * rowLength);

  const cx = width / 2;
  const cy = height / 2;

  for (let y = 0; y < height; y++) {
    const rowOffset = y * rowLength;
    rawData[rowOffset] = 0;

    for (let x = 0; x < width; x++) {
      const pxOffset = rowOffset + 1 + x * 4;

      // Rounded square badge
      const cornerRadius = size * 0.24;
      const halfW = width / 2;
      const halfH = height / 2;
      const absX = Math.abs(x + 0.5 - cx);
      const absY = Math.abs(y + 0.5 - cy);
      const inBoxX = absX <= halfW - cornerRadius;
      const inBoxY = absY <= halfH - cornerRadius;
      const dxCorner = Math.max(0, absX - (halfW - cornerRadius));
      const dyCorner = Math.max(0, absY - (halfH - cornerRadius));
      const isInsideCard = inBoxX || inBoxY || dxCorner * dxCorner + dyCorner * dyCorner <= cornerRadius * cornerRadius;

      if (!isInsideCard) {
        rawData[pxOffset] = 0;
        rawData[pxOffset + 1] = 0;
        rawData[pxOffset + 2] = 0;
        rawData[pxOffset + 3] = 0;
        continue;
      }

      // Normalized coordinates (0..1)
      const nx = (x + 0.5) / width;
      const ny = (y + 0.5) / height;

      // Draw crisp white stylized "L" + dot (LearnD brand mark)
      const inVerticalBar = nx >= 0.30 && nx <= 0.45 && ny >= 0.23 && ny <= 0.76;
      const inBottomBar = nx >= 0.30 && nx <= 0.72 && ny >= 0.62 && ny <= 0.76;
      const dotDx = nx - 0.65;
      const dotDy = ny - 0.34;
      const inAccentDot = dotDx * dotDx + dotDy * dotDy <= 0.085 * 0.085;

      if (inVerticalBar || inBottomBar) {
        // Pure white letterform
        rawData[pxOffset] = 255;
        rawData[pxOffset + 1] = 255;
        rawData[pxOffset + 2] = 255;
        rawData[pxOffset + 3] = 255;
      } else if (inAccentDot) {
        // Soft blush highlight dot (#FBD5DC)
        rawData[pxOffset] = 251;
        rawData[pxOffset + 1] = 213;
        rawData[pxOffset + 2] = 220;
        rawData[pxOffset + 3] = 255;
      } else {
        // LearnD Crimson gradient (#C81E45 -> #9F1239)
        const grad = (x + y) / (width + height);
        rawData[pxOffset] = Math.round(200 - 41 * grad);
        rawData[pxOffset + 1] = Math.round(30 - 12 * grad);
        rawData[pxOffset + 2] = Math.round(69 - 12 * grad);
        rawData[pxOffset + 3] = 255;
      }
    }
  }

  const compressed = zlib.deflateSync(rawData);

  function makeChunk(type, data) {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length, 0);

    const typeBuffer = Buffer.from(type, 'ascii');
    const body = Buffer.concat([typeBuffer, data]);

    const crcBuffer = Buffer.alloc(4);
    crcBuffer.writeUInt32BE(crc32(body), 0);

    return Buffer.concat([len, body, crcBuffer]);
  }

  function crc32(buf) {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = (crc >>> 8) ^ crcTable[(crc ^ buf[i]) & 0xff];
    }
    return (crc ^ 0xffffffff) >>> 0;
  }

  const signature = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

  const ihdrData = Buffer.alloc(13);
  ihdrData.writeUInt32BE(width, 0);
  ihdrData.writeUInt32BE(height, 4);
  ihdrData[8] = 8;
  ihdrData[9] = 6;
  ihdrData[10] = 0;
  ihdrData[11] = 0;
  ihdrData[12] = 0;

  const ihdrChunk = makeChunk('IHDR', ihdrData);
  const idatChunk = makeChunk('IDAT', compressed);
  const iendChunk = makeChunk('IEND', Buffer.alloc(0));

  return Buffer.concat([signature, ihdrChunk, idatChunk, iendChunk]);
}

const crcTable = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    if (c & 1) {
      c = 0xedb88320 ^ (c >>> 1);
    } else {
      c = c >>> 1;
    }
  }
  crcTable[n] = c;
}

const iconsDir = path.join(__dirname, 'icons');
if (!fs.existsSync(iconsDir)) {
  fs.mkdirSync(iconsDir, { recursive: true });
}

[16, 48, 128].forEach((size) => {
  const pngBuffer = createPNG(size);
  const filePath = path.join(iconsDir, `icon${size}.png`);
  fs.writeFileSync(filePath, pngBuffer);
  console.log(`Generated ${filePath} (${pngBuffer.length} bytes)`);
});
