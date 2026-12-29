import { clamp } from './utils';

export function computePeaks(buffer: AudioBuffer, buckets = 900): Float32Array {
  const channel = buffer.getChannelData(0);
  const peaks = new Float32Array(buckets);
  const step = Math.max(1, Math.floor(channel.length / buckets));
  for (let i = 0; i < buckets; i += 1) {
    const start = i * step;
    const end = Math.min(channel.length, start + step);
    let peak = 0;
    for (let j = start; j < end; j += 1) {
      const value = Math.abs(channel[j]);
      if (value > peak) peak = value;
    }
    peaks[i] = peak;
  }
  return peaks;
}

export function encodeWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const sampleRate = buffer.sampleRate;
  const frames = buffer.length;
  const blockAlign = channels * 2;
  const dataSize = frames * blockAlign;
  const output = new ArrayBuffer(44 + dataSize);
  const view = new DataView(output);

  const writeString = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeString(36, 'data');
  view.setUint32(40, dataSize, true);

  const channelData: Float32Array[] = [];
  for (let c = 0; c < channels; c += 1) channelData.push(buffer.getChannelData(c));

  let offset = 44;
  for (let i = 0; i < frames; i += 1) {
    for (let c = 0; c < channels; c += 1) {
      const sample = Math.max(-1, Math.min(1, channelData[c][i]));
      view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
      offset += 2;
    }
  }

  return new Blob([output], { type: 'audio/wav' });
}

export interface WaveOptions {
  /** -1..1 ripple that animates bars near the playhead while audio is playing. */
  pulse?: number;
}

function fillRoundedBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  if (typeof ctx.roundRect === 'function') {
    ctx.beginPath();
    ctx.roundRect(x, y, w, h, r);
    ctx.fill();
    return;
  }
  ctx.fillRect(x, y, w, h);
}

/**
 * Vertical-bar waveform (emerald → cyan gradient) drawn from real amplitude heights.
 * Bars before `progress` are lit with the gradient; the rest stay dim.
 */
export function drawBars(
  canvas: HTMLCanvasElement,
  heights: Float32Array,
  progress: number,
  options: WaveOptions = {},
): void {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const width = canvas.clientWidth || 600;
  const height = canvas.clientHeight || 128;
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);

  ctx.fillStyle = 'rgba(52, 211, 153, 0.10)';
  ctx.fillRect(0, height / 2 - 0.5, width, 1);

  const count = heights.length;
  if (count === 0) return;

  const gradient = ctx.createLinearGradient(0, 0, width, 0);
  gradient.addColorStop(0, '#10b981');
  gradient.addColorStop(0.5, '#34d399');
  gradient.addColorStop(1, '#22d3ee');

  const slot = width / count;
  const gap = Math.min(3, Math.max(1, slot * 0.36));
  const barW = Math.max(1.5, slot - gap);
  const radius = Math.min(barW / 2, 3);
  const middle = height / 2;
  const maxH = height * 0.88;
  const pulse = options.pulse ?? 0;
  const head = clamp(progress, 0, 1) * count;

  for (let i = 0; i < count; i += 1) {
    let value = heights[i];
    if (!Number.isFinite(value) || value < 0) value = 0;
    if (pulse) {
      const dist = Math.abs(i + 0.5 - head);
      if (dist < 6) value *= 1 + pulse * 0.22 * (1 - dist / 6);
    }
    const barH = Math.max(3, Math.min(1, value) * maxH);
    const x = i * slot + gap / 2;
    const played = (i + 0.5) / count <= progress;
    ctx.fillStyle = played ? gradient : 'rgba(52, 211, 153, 0.22)';
    fillRoundedBar(ctx, x, middle - barH / 2, barW, barH, radius);
  }

  if (progress > 0 && progress < 1) {
    const x = progress * width;
    ctx.save();
    ctx.shadowColor = 'rgba(34, 211, 238, 0.85)';
    ctx.shadowBlur = 8;
    ctx.fillStyle = '#ccfbf1';
    ctx.fillRect(x - 1, 5, 2, height - 10);
    ctx.restore();
  }
}

function resamplePeaks(peaks: Float32Array, bars: number): Float32Array {
  const out = new Float32Array(bars);
  const total = peaks.length;
  for (let i = 0; i < bars; i += 1) {
    const start = Math.floor((i / bars) * total);
    const end = Math.max(start + 1, Math.floor(((i + 1) / bars) * total));
    let max = 0;
    for (let j = start; j < end && j < total; j += 1) {
      if (peaks[j] > max) max = peaks[j];
    }
    out[i] = max;
  }
  return out;
}

/** Number of bars that fit comfortably in the canvas width. */
export function barsForCanvas(canvas: HTMLCanvasElement | null): number {
  const width = canvas?.clientWidth || 600;
  return Math.round(clamp(width / 6.5, 40, 160));
}

/** Draws precomputed peaks (decoded local audio) resampled to fit the canvas. */
export function drawWaveform(
  canvas: HTMLCanvasElement,
  peaks: Float32Array,
  progress: number,
  options: WaveOptions = {},
): void {
  drawBars(canvas, resamplePeaks(peaks, barsForCanvas(canvas)), progress, options);
}

/** Idle silhouette used for streams before/after playback (no precomputed peaks). */
export function baselineHeights(bars: number): Float32Array {
  const out = new Float32Array(bars);
  for (let i = 0; i < bars; i += 1) {
    const t = (i / bars) * Math.PI * 2;
    out[i] = 0.1 + 0.16 * Math.abs(Math.sin(t * 3.1 + 0.6) * Math.cos(t * 1.7));
  }
  return out;
}
