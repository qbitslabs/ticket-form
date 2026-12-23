import QRCode from 'qrcode';
import { PNG } from 'pngjs';

// 5x7 uppercase bitmap font covering characters used in NRV27-C-0001 / NRV27-S-0001 and ASCII uppercase/digits.
const FONT_5X7: Record<string, string[]> = {
  '0': ['01110', '10001', '10011', '10101', '11001', '10001', '01110'],
  '1': ['00100', '01100', '00100', '00100', '00100', '00100', '01110'],
  '2': ['01110', '10001', '00001', '00110', '01000', '10000', '11111'],
  '3': ['11110', '00001', '00001', '01110', '00001', '00001', '11110'],
  '4': ['00010', '00110', '01010', '10010', '11111', '00010', '00010'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '6': ['00110', '01000', '10000', '11110', '10001', '10001', '01110'],
  '7': ['11111', '00001', '00010', '00100', '01000', '01000', '01000'],
  '8': ['01110', '10001', '10001', '01110', '10001', '10001', '01110'],
  '9': ['01110', '10001', '10001', '01111', '00001', '00010', '01100'],
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  B: ['11110', '10001', '10001', '11110', '10001', '10001', '11110'],
  C: ['01110', '10001', '10000', '10000', '10000', '10001', '01110'],
  D: ['11100', '10010', '10001', '10001', '10001', '10010', '11100'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  I: ['01110', '00100', '00100', '00100', '00100', '00100', '01110'],
  J: ['00111', '00010', '00010', '00010', '10010', '10010', '01100'],
  K: ['10001', '10010', '10100', '11000', '10100', '10010', '10001'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  M: ['10001', '11011', '10101', '10101', '10001', '10001', '10001'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  Q: ['01110', '10001', '10001', '10001', '10101', '10010', '01101'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  U: ['10001', '10001', '10001', '10001', '10001', '10001', '01110'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  W: ['10001', '10001', '10001', '10101', '10101', '11011', '10001'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Z: ['11111', '00001', '00010', '00100', '01000', '10000', '11111'],
  '-': ['00000', '00000', '00000', '11111', '00000', '00000', '00000'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
};

function setBlackPixel(png: PNG, x: number, y: number) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const idx = (png.width * y + x) << 2;
  png.data[idx] = 0;
  png.data[idx + 1] = 0;
  png.data[idx + 2] = 0;
  png.data[idx + 3] = 255;
}

function drawRect(png: PNG, startX: number, startY: number, width: number, height: number) {
  for (let y = startY; y < startY + height; y++) {
    for (let x = startX; x < startX + width; x++) {
      setBlackPixel(png, x, y);
    }
  }
}

/**
 * Generates a black-on-white PNG containing ONLY the passNo in the QR payload,
 * with the passNo printed in crisp bitmap text directly underneath.
 * Uses pure JS (qrcode + pngjs) so it works identically on Vercel without native fonts.
 */
export function buildPassQrPng(passNo: string): Buffer {
  const qr = QRCode.create(passNo, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const moduleData = qr.modules.data;

  const targetQrSize = 440;
  const moduleScale = Math.max(8, Math.floor(targetQrSize / moduleCount));
  const quietZoneModules = 4;
  const qrSize = (moduleCount + quietZoneModules * 2) * moduleScale;

  const label = passNo.toUpperCase();
  const charW = 5;
  const charH = 7;
  const charGap = 1;
  const maxTextScale = 6;
  const rawTextWidthUnits = label.length * charW + Math.max(0, label.length - 1) * charGap;
  const textScale = Math.max(
    2,
    Math.min(maxTextScale, Math.floor((qrSize - 64) / rawTextWidthUnits))
  );
  const textWidth = rawTextWidthUnits * textScale;
  const textHeight = charH * textScale;

  const labelGap = 12;
  const bottomPadding = 36;
  const width = qrSize;
  const height = qrSize + labelGap + textHeight + bottomPadding;

  const png = new PNG({ width, height });
  // Fill pure white opaque background
  png.data.fill(255);

  // Draw QR modules
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      const isDark = Boolean(moduleData[row * moduleCount + col]);
      if (!isDark) continue;
      const x = (col + quietZoneModules) * moduleScale;
      const y = (row + quietZoneModules) * moduleScale;
      drawRect(png, x, y, moduleScale, moduleScale);
    }
  }

  // Draw centered passNo label underneath the QR
  const textStartX = Math.floor((width - textWidth) / 2);
  const textStartY = qrSize + labelGap;

  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    const glyphX = textStartX + i * (charW + charGap) * textScale;

    for (let gy = 0; gy < charH; gy++) {
      const rowBits = glyph[gy];
      for (let gx = 0; gx < charW; gx++) {
        if (rowBits[gx] === '1') {
          drawRect(png, glyphX + gx * textScale, textStartY + gy * textScale, textScale, textScale);
        }
      }
    }
  }

  return PNG.sync.write(png);
}
