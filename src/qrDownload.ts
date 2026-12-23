import QRCode from 'qrcode';

// Exact inner white QR square measured from the 1024x1536 ticket template
const QR_BOX = {
  x: 308,
  y: 969,
  width: 409,
  height: 374,
} as const;

let templateImagePromise: Promise<HTMLImageElement> | null = null;

function loadTemplateImage(): Promise<HTMLImageElement> {
  if (!templateImagePromise) {
    templateImagePromise = new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => resolve(img);
      img.onerror = () => {
        templateImagePromise = null;
        reject(new Error('Failed to load ticket template image.'));
      };
      img.src = '/ticket-template.jpg';
    });
  }
  return templateImagePromise;
}

/**
 * Generates the ticket PNG with the QR code (encoding ONLY passNo) and passNo text
 * centered inside the white QR box, then downloads it as <passNo>.png.
 */
export async function downloadPassQrPng(passNo: string) {
  const template = await loadTemplateImage();

  const canvas = document.createElement('canvas');
  canvas.width = template.naturalWidth || 1024;
  canvas.height = template.naturalHeight || 1536;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  // Draw base ticket template
  ctx.drawImage(template, 0, 0, canvas.width, canvas.height);

  // Clear inner box to pure white
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(QR_BOX.x, QR_BOX.y, QR_BOX.width, QR_BOX.height);

  const qr = QRCode.create(passNo, { errorCorrectionLevel: 'M' });
  const moduleCount = qr.modules.size;
  const moduleData = qr.modules.data;

  const innerPadX = 24;
  const innerPadTop = 18;
  const innerPadBottom = 16;
  const labelGap = 12;
  const fontSize = 30;

  const maxQrW = QR_BOX.width - innerPadX * 2;
  const maxQrH = QR_BOX.height - innerPadTop - innerPadBottom - labelGap - fontSize;
  const moduleScale = Math.max(1, Math.floor(Math.min(maxQrW, maxQrH) / moduleCount));
  const qrDrawSize = moduleCount * moduleScale;

  const totalContentH = qrDrawSize + labelGap + fontSize;
  const qrStartX = QR_BOX.x + Math.floor((QR_BOX.width - qrDrawSize) / 2);
  const qrStartY = QR_BOX.y + Math.floor((QR_BOX.height - totalContentH) / 2);

  // Black QR modules
  ctx.fillStyle = '#000000';
  for (let row = 0; row < moduleCount; row++) {
    for (let col = 0; col < moduleCount; col++) {
      if (!moduleData[row * moduleCount + col]) continue;
      ctx.fillRect(
        qrStartX + col * moduleScale,
        qrStartY + row * moduleScale,
        moduleScale,
        moduleScale
      );
    }
  }

  // Pass number label underneath
  ctx.font = `700 ${fontSize}px ui-monospace, SFMono-Regular, Menlo, Consolas, monospace`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'top';
  ctx.fillText(passNo.toUpperCase(), QR_BOX.x + QR_BOX.width / 2, qrStartY + qrDrawSize + labelGap);

  const safeName = passNo.replace(/[^A-Za-z0-9_-]/g, '') || 'ticket';

  canvas.toBlob((blob) => {
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${safeName}.png`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, 'image/png');
}
