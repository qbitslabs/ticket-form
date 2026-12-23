import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { PNG } from 'pngjs';

// Exact inner white QR square measured from the 768x1152 optimized ticket template
const QR_BOX = {
  x: 231,
  y: 727,
  width: 307,
  height: 280,
} as const;

// 5x7 uppercase bitmap font covering digits, uppercase ASCII, dash, and space.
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

let cachedTemplate: PNG | null = null;

function loadTemplatePng(): PNG {
  if (cachedTemplate) return cachedTemplate;

  const moduleDir = dirname(fileURLToPath(import.meta.url));
  const candidates = [
    join(process.cwd(), 'api', 'ticket-template.png'),
    join(moduleDir, 'ticket-template.png'),
  ];

  for (const candidate of candidates) {
    try {
      const bytes = readFileSync(candidate);
      cachedTemplate = PNG.sync.read(bytes);
      return cachedTemplate;
    } catch {
      // try next path
    }
  }

  throw new Error('Could not load ticket-template.png for QR ticket generation.');
}

function setPixel(png: PNG, x: number, y: number, r: number, g: number, b: number) {
  if (x < 0 || y < 0 || x >= png.width || y >= png.height) return;
  const idx = (png.width * y + x) << 2;
  png.data[idx] = r;
  png.data[idx + 1] = g;
  png.data[idx + 2] = b;
  png.data[idx + 3] = 255;
}

function drawRect(
  png: PNG,
  startX: number,
  startY: number,
  width: number,
  height: number,
  shade: 0 | 255
) {
  for (let y = startY; y < startY + height; y++) {
    for (let x = startX; x < startX + width; x++) {
      setPixel(png, x, y, shade, shade, shade);
    }
  }
}

/**
 * Generates the ticket PNG with the QR code (encoding ONLY passNo) and passNo text
 * centered inside the white QR box of ticket-template.png.
 */
export function buildPassQrPng(passNo: string): Buffer {
  const base = loadTemplatePng();
  const png = new PNG({ width: base.width, height: base.height });
  base.data.copy(png.data);

  // Clear inner box to pure white so there are no compression fringes
  drawRect(png, QR_BOX.x, QR_BOX.y, QR_BOX.width, QR_BOX.height, 255);

  const qr = QRCode.create(passNo, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const moduleData = qr.modules.data;

  // Reserve room inside the white box for the passNo label below the QR
  const innerPadX = 18;
  const innerPadTop = 14;
  const innerPadBottom = 12;
  const labelGap = 10;

  const label = passNo.toUpperCase();
  const charW = 5;
  const charH = 7;
  const charGap = 1;
  const rawTextW = label.length * charW + Math.max(0, label.length - 1) * charGap;
  const textScale = Math.max(
    2,
    Math.min(4, Math.floor((QR_BOX.width - innerPadX * 2) / rawTextW))
  );
  const textW = rawTextW * textScale;
  const textH = charH * textScale;

  const maxQrW = QR_BOX.width - innerPadX * 2;
  const maxQrH = QR_BOX.height - innerPadTop - innerPadBottom - labelGap - textH;
  const moduleScale = Math.max(1, Math.floor(Math.min(maxQrW, maxQrH) / moduleCount));
  const qrDrawSize = moduleCount * moduleScale;

  const totalContentH = qrDrawSize + labelGap + textH;
  const qrStartX = QR_BOX.x + Math.floor((QR_BOX.width - qrDrawSize) / 2);
  const qrStartY = QR_BOX.y + Math.floor((QR_BOX.height - totalContentH) / 2);

  // Draw black QR modules
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (!moduleData[row * moduleCount + col]) continue;
      drawRect(
        png,
        qrStartX + col * moduleScale,
        qrStartY + row * moduleScale,
        moduleScale,
        moduleScale,
        0
      );
    }
  }

  // Draw centered passNo label underneath the QR
  const textStartX = QR_BOX.x + Math.floor((QR_BOX.width - textW) / 2);
  const textStartY = qrStartY + qrDrawSize + labelGap;

  for (let i = 0; i < label.length; i++) {
    const ch = label[i];
    const glyph = FONT_5X7[ch] || FONT_5X7[' '];
    const glyphX = textStartX + i * (charW + charGap) * textScale;

    for (let gy = 0; gy < charH; gy++) {
      const rowBits = glyph[gy];
      for (let gx = 0; gx < charW; gx++) {
        if (rowBits[gx] === '1') {
          drawRect(png, glyphX + gx * textScale, textStartY + gy * textScale, textScale, textScale, 0);
        }
      }
    }
  }

  // Fast zlib compression & no row filtering keeps pure-JS PNG encoding very fast on serverless
  return PNG.sync.write(png, {
    deflateLevel: 1,
    deflateStrategy: 1,
    filterType: 0,
  });
}
