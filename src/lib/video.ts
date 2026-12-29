export interface BypassOptions {
  resolution: 'vertical' | 'original';
  sharpen: boolean;
  bitrateMbps: 8 | 12;
}

export interface BypassProgress {
  percent: number;
  currentTime: number;
  duration: number;
}

export interface BypassResult {
  blob: Blob;
  url: string;
  mime: string;
  width: number;
  height: number;
  duration: number;
}

export class BypassCancelledError extends Error {
  constructor() {
    super('Proses dibatalkan.');
    this.name = 'BypassCancelledError';
  }
}

function waitEvent(target: HTMLVideoElement, event: string, timeoutMs = 20000): Promise<void> {
  return new Promise((resolve, reject) => {
    const cleanup = () => {
      target.removeEventListener(event, onDone);
      target.removeEventListener('error', onError);
      window.clearTimeout(timer);
    };
    const onDone = () => {
      cleanup();
      resolve();
    };
    const onError = () => {
      cleanup();
      reject(new Error('Berkas video tidak dapat dibaca browser ini.'));
    };
    const timer = window.setTimeout(() => {
      cleanup();
      reject(new Error('Video terlalu lama dimuat. Coba berkas lain.'));
    }, timeoutMs);
    target.addEventListener(event, onDone, { once: true });
    target.addEventListener('error', onError, { once: true });
  });
}

function pickMime(): string {
  const candidates = [
    'video/mp4;codecs=avc1',
    'video/mp4',
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
  ];
  for (const mime of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

function even(value: number): number {
  const rounded = Math.round(value);
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

function targetSize(video: HTMLVideoElement, mode: BypassOptions['resolution']): { width: number; height: number } {
  if (mode === 'vertical') return { width: 1080, height: 1920 };
  const longest = Math.max(video.videoWidth || 1280, video.videoHeight || 720);
  const scale = Math.min(1, 1920 / longest);
  return {
    width: even(Math.max(2, (video.videoWidth || 1280) * scale)),
    height: even(Math.max(2, (video.videoHeight || 720) * scale)),
  };
}

export async function transcodeVideo(
  file: File,
  options: BypassOptions,
  onProgress: (progress: BypassProgress) => void,
  signal: AbortSignal,
): Promise<BypassResult> {
  const objectUrl = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.playsInline = true;
  video.preload = 'auto';
  video.src = objectUrl;

  let audioCtx: AudioContext | null = null;
  let frameHandle = 0;
  let watchdog = 0;
  let recorder: MediaRecorder | null = null;
  let canvasStream: MediaStream | null = null;

  try {
    await waitEvent(video, 'loadedmetadata');
    if (!video.videoWidth || !video.videoHeight) {
      // Some MP4 files only expose their dimensions once the first frame is decoded.
      await waitEvent(video, 'loadeddata');
    }
    if (!video.videoWidth || !video.videoHeight) {
      throw new Error(
        'Browser tidak dapat mendekode trek video ini (umumnya codec HEVC/H.265). Gunakan video H.264 (MP4) atau WebM.',
      );
    }
    if (!Number.isFinite(video.duration) || video.duration <= 0) {
      throw new Error('Durasi video tidak terbaca. Format ini belum didukung browser.');
    }

    const { width, height } = targetSize(video, options.resolution);
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Kanvas 2D tidak tersedia di browser ini.');
    if (options.sharpen) {
      ctx.filter = 'contrast(1.1) saturate(1.08) brightness(1.01)';
    }

    let lastDraw = 0;
    const drawFrame = (scheduleNext: boolean) => {
      if (video.ended || video.paused) return;
      const vw = video.videoWidth;
      const vh = video.videoHeight;
      const scale = Math.max(width / vw, height / vh);
      const dw = vw * scale;
      const dh = vh * scale;
      ctx.drawImage(video, (width - dw) / 2, (height - dh) / 2, dw, dh);
      lastDraw = performance.now();
      onProgress({
        percent: Math.min(100, (video.currentTime / video.duration) * 100),
        currentTime: video.currentTime,
        duration: video.duration,
      });
      if (scheduleNext) frameHandle = requestAnimationFrame(() => drawFrame(true));
    };
    // requestAnimationFrame drives the 60FPS loop; this watchdog keeps frames flowing when a tab is throttled.
    watchdog = window.setInterval(() => {
      if (!video.paused && !video.ended && performance.now() - lastDraw > 45) drawFrame(false);
    }, 25);

    canvasStream = canvas.captureStream(60);

    try {
      audioCtx = new AudioContext();
      const source = audioCtx.createMediaElementSource(video);
      const destination = audioCtx.createMediaStreamDestination();
      source.connect(destination);
      await audioCtx.resume();
      if (destination.stream.getAudioTracks().length > 0) {
        audioCtx.resume().catch(() => undefined);
        destination.stream.getAudioTracks().forEach((track) => canvasStream?.addTrack(track));
      }
    } catch {
      audioCtx = null;
    }

    const mime = pickMime();
    const recorderOptions: MediaRecorderOptions = {
      videoBitsPerSecond: options.bitrateMbps * 1_000_000,
    };
    if (mime) recorderOptions.mimeType = mime;

    recorder = new MediaRecorder(canvasStream, recorderOptions);
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (event) => {
      if (event.data && event.data.size > 0) chunks.push(event.data);
    };

    const recorded = new Promise<Blob>((resolve, reject) => {
      if (!recorder) {
        reject(new Error('MediaRecorder tidak tersedia.'));
        return;
      }
      recorder.onstop = () => {
        const type = recorder?.mimeType || mime || 'video/webm';
        resolve(new Blob(chunks, { type }));
      };
      recorder.onerror = () => reject(new Error('Perekaman video gagal di browser ini.'));
    });

    const stopped = new Promise<void>((resolve) => {
      video.addEventListener('ended', () => resolve(), { once: true });
      signal.addEventListener('abort', () => resolve(), { once: true });
    });

    recorder.start(300);
    drawFrame(true);
    await video.play();

    const safety = window.setTimeout(
      () => {
        if (recorder?.state === 'recording') recorder.stop();
      },
      (video.duration + 3) * 1000,
    );

    await stopped;
    window.clearTimeout(safety);
    onProgress({ percent: 100, currentTime: video.duration, duration: video.duration });

    if (recorder.state !== 'inactive') recorder.stop();
    const blob = await recorded;

    if (signal.aborted) throw new BypassCancelledError();
    if (blob.size === 0) throw new Error('Hasil rekaman kosong. Coba video dengan durasi lebih pendek.');

    return {
      blob,
      url: URL.createObjectURL(blob),
      mime: blob.type || mime || 'video/webm',
      width,
      height,
      duration: video.duration,
    };
  } finally {
    cancelAnimationFrame(frameHandle);
    window.clearInterval(watchdog);
    if (recorder && recorder.state !== 'inactive') {
      try {
        recorder.stop();
      } catch {
        /* recorder already torn down */
      }
    }
    canvasStream?.getTracks().forEach((track) => track.stop());
    video.pause();
    video.removeAttribute('src');
    video.load();
    URL.revokeObjectURL(objectUrl);
    if (audioCtx) {
      await audioCtx.close().catch(() => undefined);
    }
  }
}

export async function createSampleVideo(onProgress?: (percent: number) => void): Promise<File> {
  const width = 720;
  const height = 1280;
  const duration = 6;
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Kanvas 2D tidak tersedia di browser ini.');

  const mime = pickMime() || 'video/webm';
  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(stream, {
    mimeType: MediaRecorder.isTypeSupported(mime) ? mime : undefined,
    videoBitsPerSecond: 4_000_000,
  });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (event) => {
    if (event.data.size > 0) chunks.push(event.data);
  };

  const done = new Promise<Blob>((resolve) => {
    recorder.onstop = () => resolve(new Blob(chunks, { type: mime }));
  });

  const startedAt = performance.now();
  let handle = 0;
  let lastDraw = 0;

  const finish = () => {
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach((track) => track.stop());
  };
  // Timers, not requestAnimationFrame, decide when the clip ends so throttled tabs still finish.
  const stopTimer = window.setTimeout(finish, duration * 1000 + 120);

  const draw = (scheduleNext: boolean) => {
    const elapsed = (performance.now() - startedAt) / 1000;
    const t = Math.min(1, elapsed / duration);
    const gradient = ctx.createLinearGradient(0, 0, width, height);
    gradient.addColorStop(0, `hsl(${170 + Math.sin(elapsed) * 30}, 60%, 12%)`);
    gradient.addColorStop(0.6, `hsl(${215 + Math.cos(elapsed * 0.8) * 35}, 70%, 18%)`);
    gradient.addColorStop(1, '#090d12');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, width, height);

    for (let i = 0; i < 5; i += 1) {
      const phase = elapsed * 1.4 + i * 0.9;
      const x = width / 2 + Math.cos(phase) * (width * 0.3);
      const y = height / 2 + Math.sin(phase * 0.8) * (height * 0.28);
      const radius = 50 + i * 26 + Math.sin(phase * 2) * 16;
      ctx.beginPath();
      ctx.fillStyle = i % 2 === 0 ? 'rgba(16,185,129,0.55)' : 'rgba(245,158,11,0.45)';
      ctx.arc(x, y, Math.max(8, radius), 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.fillStyle = '#f8fafc';
    ctx.font = '700 56px "Plus Jakarta Sans", sans-serif';
    ctx.textAlign = 'center';
    ctx.fillText('EDITCHER SAMPLE', width / 2, height - 220);
    ctx.fillStyle = '#10b981';
    const barWidth = (width - 160) * t;
    ctx.fillRect(80, height - 180, barWidth, 10);
    ctx.font = '400 34px "JetBrains Mono", monospace';
    ctx.fillStyle = 'rgba(248,250,252,0.75)';
    ctx.fillText(`${elapsed.toFixed(1)}s / ${duration.toFixed(0)}s`, width / 2, height - 110);

    lastDraw = performance.now();
    onProgress?.(Math.round(t * 100));
    if (scheduleNext && elapsed < duration) handle = requestAnimationFrame(() => draw(true));
  };

  const watchdog = window.setInterval(() => {
    if (performance.now() - lastDraw > 45) draw(false);
  }, 25);

  recorder.start(250);
  draw(true);
  const blob = await done;
  window.clearTimeout(stopTimer);
  window.clearInterval(watchdog);
  cancelAnimationFrame(handle);
  stream.getTracks().forEach((track) => track.stop());
  const extension = mime.includes('mp4') ? 'mp4' : 'webm';
  const baseType = (blob.type || mime).split(';')[0] || 'video/webm';
  return new File([blob], `editcher-contoh-vertikal.${extension}`, { type: baseType });
}
