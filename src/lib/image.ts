const MAX_SIDE = 3840;

export interface PhotoSettings {
  scale: 2 | 4;
  sharpness: number;
  clarity: number;
  denoise: number;
}

export interface PhotoResult {
  blob: Blob;
  url: string;
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  origWidth: number;
  origHeight: number;
}

async function decodeImage(file: File): Promise<ImageBitmap> {
  if ('createImageBitmap' in window) {
    try {
      return await createImageBitmap(file);
    } catch {
      /* fall back to HTMLImageElement below */
    }
  }
  const url = URL.createObjectURL(file);
  try {
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
    await img.decode();
    return await createImageBitmap(img);
  } finally {
    URL.revokeObjectURL(url);
  }
}

function blurChannel(
  src: Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Uint8ClampedArray {
  const out = new Uint8ClampedArray(src.length);
  const temp = new Uint8ClampedArray(src.length);
  const span = radius * 2 + 1;

  for (let y = 0; y < height; y += 1) {
    const row = y * width * 4;
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let x = -radius; x <= radius; x += 1) {
        const px = Math.min(width - 1, Math.max(0, x));
        sum += src[row + px * 4 + c];
      }
      for (let x = 0; x < width; x += 1) {
        temp[row + x * 4 + c] = sum / span;
        const addX = Math.min(width - 1, x + radius + 1);
        const subX = Math.max(0, x - radius);
        sum += src[row + addX * 4 + c] - src[row + subX * 4 + c];
      }
    }
  }

  for (let x = 0; x < width; x += 1) {
    for (let c = 0; c < 3; c += 1) {
      let sum = 0;
      for (let y = -radius; y <= radius; y += 1) {
        const py = Math.min(height - 1, Math.max(0, y));
        sum += temp[(py * width + x) * 4 + c];
      }
      for (let y = 0; y < height; y += 1) {
        out[(y * width + x) * 4 + c] = sum / span;
        const addY = Math.min(height - 1, y + radius + 1);
        const subY = Math.max(0, y - radius);
        sum += temp[(addY * width + x) * 4 + c] - temp[(subY * width + x) * 4 + c];
      }
    }
  }

  for (let i = 3; i < src.length; i += 4) out[i] = src[i];
  return out;
}

function blendDetail(
  base: Uint8ClampedArray,
  detailSource: Uint8ClampedArray,
  amount: number,
  midtoneBoost = false,
): void {
  for (let i = 0; i < base.length; i += 4) {
    const luma = 0.299 * base[i] + 0.587 * base[i + 1] + 0.114 * base[i + 2];
    const mid = midtoneBoost ? Math.sin((luma / 255) * Math.PI) : 1;
    const gain = amount * (0.35 + 0.65 * mid);
    base[i] = base[i] + (base[i] - detailSource[i]) * gain;
    base[i + 1] = base[i + 1] + (base[i + 1] - detailSource[i + 1]) * gain;
    base[i + 2] = base[i + 2] + (base[i + 2] - detailSource[i + 2]) * gain;
  }
}

export async function processPhoto(file: File, settings: PhotoSettings): Promise<PhotoResult> {
  const bitmap = await decodeImage(file);
  const origWidth = bitmap.width;
  const origHeight = bitmap.height;
  const longest = Math.max(origWidth, origHeight);
  const requested = settings.scale;
  const maxScale = Math.min(requested, MAX_SIDE / longest);
  const scale = Math.max(1, maxScale);
  const width = Math.max(1, Math.round(origWidth * scale));
  const height = Math.max(1, Math.round(origHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) {
    bitmap.close();
    throw new Error('Kanvas 2D tidak tersedia di browser ini.');
  }

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();

  const frame = ctx.getImageData(0, 0, width, height);
  const data = frame.data;

  const denoise = Math.round((settings.denoise / 100) * 90);
  if (denoise > 0) {
    const smoothed = blurChannel(data, width, height, 1);
    const amount = denoise / 100;
    for (let i = 0; i < data.length; i += 4) {
      for (let c = 0; c < 3; c += 1) {
        data[i + c] = data[i + c] * (1 - amount) + smoothed[i + c] * amount;
      }
    }
  }

  if (settings.sharpness > 0) {
    const blurred = blurChannel(data, width, height, 1);
    blendDetail(data, blurred, (settings.sharpness / 100) * 1.7);
  }

  if (settings.clarity > 0) {
    const radius = Math.max(3, Math.round(Math.min(width, height) / 180));
    const blurred = blurChannel(data, width, height, radius);
    blendDetail(data, blurred, (settings.clarity / 100) * 0.9, true);
  }

  ctx.putImageData(frame, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Gagal mengencode gambar.'))),
      'image/png',
    );
  });

  return {
    blob,
    url: URL.createObjectURL(blob),
    canvas,
    width,
    height,
    origWidth,
    origHeight,
  };
}

export async function canvasToImageBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg'): Promise<Blob> {
  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('Gagal mengencode gambar.'))),
      type,
      type === 'image/jpeg' ? 0.94 : undefined,
    );
  });
}

export async function makeThumbnail(source: Blob, maxSide = 160): Promise<string> {
  const bitmap = await createImageBitmap(source);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    bitmap.close();
    throw new Error('Kanvas 2D tidak tersedia di browser ini.');
  }
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const dataUrl = canvas.toDataURL('image/jpeg', 0.72);
  if (dataUrl.length > 90_000) {
    return canvas.toDataURL('image/jpeg', 0.5);
  }
  return dataUrl;
}

function drawScene(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  const sky = ctx.createLinearGradient(0, 0, 0, height);
  sky.addColorStop(0, '#1c3a63');
  sky.addColorStop(0.45, '#e07b4f');
  sky.addColorStop(1, '#f7c873');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  const sun = ctx.createRadialGradient(width * 0.68, height * 0.42, 4, width * 0.68, height * 0.42, width * 0.32);
  sun.addColorStop(0, 'rgba(255,247,214,0.95)');
  sun.addColorStop(1, 'rgba(255,200,120,0)');
  ctx.fillStyle = sun;
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#132033';
  ctx.beginPath();
  ctx.moveTo(0, height * 0.72);
  ctx.lineTo(width * 0.22, height * 0.5);
  ctx.lineTo(width * 0.38, height * 0.66);
  ctx.lineTo(width * 0.55, height * 0.46);
  ctx.lineTo(width * 0.78, height * 0.7);
  ctx.lineTo(width, height * 0.55);
  ctx.lineTo(width, height);
  ctx.lineTo(0, height);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = 'rgba(9,13,18,0.9)';
  ctx.fillRect(0, height * 0.84, width, height * 0.16);
  ctx.fillStyle = '#10b981';
  ctx.fillRect(width * 0.08, height * 0.88, width * 0.18, height * 0.012);

  ctx.strokeStyle = 'rgba(255,255,255,0.35)';
  ctx.lineWidth = Math.max(1, width * 0.004);
  ctx.beginPath();
  for (let i = 0; i < 5; i += 1) {
    const y = height * (0.15 + i * 0.035);
    ctx.moveTo(width * 0.1, y);
    ctx.lineTo(width * (0.32 + i * 0.02), y);
  }
  ctx.stroke();
}

export async function createSamplePhoto(): Promise<File> {
  const width = 1600;
  const height = 2000;
  const hi = document.createElement('canvas');
  hi.width = width;
  hi.height = height;
  const hiCtx = hi.getContext('2d');
  if (!hiCtx) throw new Error('Kanvas 2D tidak tersedia di browser ini.');
  drawScene(hiCtx, width, height);

  hiCtx.fillStyle = 'rgba(255,255,255,0.9)';
  hiCtx.font = '700 74px "Plus Jakarta Sans", sans-serif';
  hiCtx.fillText('EDITCHER SAMPLE', 96, height - 260);
  hiCtx.font = '400 46px "DM Sans", sans-serif';
  hiCtx.fillText('Uji ketajaman 2x / 4x di sini', 96, height - 190);

  const small = document.createElement('canvas');
  small.width = 160;
  small.height = 200;
  const smallCtx = small.getContext('2d');
  if (!smallCtx) throw new Error('Kanvas 2D tidak tersedia di browser ini.');
  smallCtx.drawImage(hi, 0, 0, small.width, small.height);

  const out = document.createElement('canvas');
  out.width = width;
  out.height = height;
  const outCtx = out.getContext('2d', { willReadFrequently: true });
  if (!outCtx) throw new Error('Kanvas 2D tidak tersedia di browser ini.');
  outCtx.imageSmoothingEnabled = true;
  outCtx.imageSmoothingQuality = 'high';
  outCtx.drawImage(small, 0, 0, width, height);

  const frame = outCtx.getImageData(0, 0, width, height);
  for (let i = 0; i < frame.data.length; i += 4) {
    const noise = (Math.random() - 0.5) * 16;
    frame.data[i] += noise;
    frame.data[i + 1] += noise;
    frame.data[i + 2] += noise;
  }
  outCtx.putImageData(frame, 0, 0);

  const blob = await new Promise<Blob>((resolve, reject) => {
    out.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Gagal membuat foto sampel.'))),
      'image/jpeg',
      0.82,
    );
  });
  return new File([blob], 'editcher-contoh-buram.jpg', { type: 'image/jpeg' });
}
