import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import {
  AudioLines,
  ClipboardPaste,
  Download,
  Link2,
  Music4,
  Pause,
  Play,
  Search,
  UploadCloud,
} from 'lucide-react';
import { Alert, Button, Dropzone, EmptyState, LinkButton, Notice, Panel, Segmented } from '../components/ui';
import { isTikTokUrl, proxyUrl, resolveTikTok, type TikTokResolveResponse } from '../lib/api';
import {
  barsForCanvas,
  baselineHeights,
  computePeaks,
  drawBars,
  drawWaveform,
  encodeWav,
} from '../lib/audio';
import { addHistory, takePendingLink } from '../lib/storage';
import { clamp, downloadBlob, errorMessage, formatBytes, formatDuration, sanitizeFilename } from '../lib/utils';

interface LoadedAudio {
  buffer: AudioBuffer;
  peaks: Float32Array;
  name: string;
  sourceSize: number;
}

type Source = 'link' | 'local';

const ACCEPTED_VIDEO = ['video/mp4', 'video/quicktime', 'video/webm'];

export function AudioMp3() {
  const [source, setSource] = useState<Source>('link');
  const [error, setError] = useState('');

  // Link TikTok
  const [url, setUrl] = useState('');
  const [resolving, setResolving] = useState(false);
  const [data, setData] = useState<TikTokResolveResponse | null>(null);
  const [linkPlaying, setLinkPlaying] = useState(false);
  const [linkTime, setLinkTime] = useState(0);
  const [linkDuration, setLinkDuration] = useState(0);

  // Local video
  const [decoding, setDecoding] = useState(false);
  const [audio, setAudio] = useState<LoadedAudio | null>(null);
  const [encoding, setEncoding] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);

  // Local playback graph
  const localCtxRef = useRef<AudioContext | null>(null);
  const localAudioRef = useRef<LoadedAudio | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const startCtxTimeRef = useRef(0);
  const offsetRef = useRef(0);
  const rafLocalRef = useRef(0);
  const playingRef = useRef(false);
  const canvasLocalRef = useRef<HTMLCanvasElement>(null);

  // Link playback graph + live waveform
  const linkAudioRef = useRef<HTMLAudioElement>(null);
  const linkCtxRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const freqRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const heightsRef = useRef<Float32Array>(new Float32Array(0));
  const rafLinkRef = useRef(0);
  const linkTimeRef = useRef(0);
  const linkDurationRef = useRef(0);
  const linkDecayRef = useRef(0);
  const linkSrcRef = useRef('');
  const canvasLinkRef = useRef<HTMLCanvasElement>(null);

  localAudioRef.current = audio;

  const tiktokTitle = data?.musicTitle || data?.title || 'Video TikTok';
  const tiktokBase = sanitizeFilename(tiktokTitle, 'tiktok-audio');
  const linkSrc = data?.musicUrl
    ? proxyUrl(data.musicUrl, `${tiktokBase}.mp3`, 'stream')
    : '';
  linkSrcRef.current = linkSrc;

  useEffect(() => {
    const pending = takePendingLink();
    if (pending) setUrl(pending);
  }, []);

  /* ----------------------------- Local playback ----------------------------- */

  const currentOffset = useCallback(() => {
    const ctx = localCtxRef.current;
    const current = localAudioRef.current;
    if (!current) return 0;
    if (ctx && sourceRef.current) {
      return Math.min(
        current.buffer.duration,
        Math.max(0, offsetRef.current + (ctx.currentTime - startCtxTimeRef.current)),
      );
    }
    return offsetRef.current;
  }, []);

  const redrawLocal = useCallback(() => {
    const canvas = canvasLocalRef.current;
    const current = localAudioRef.current;
    if (!canvas || !current) return;
    const ratio = current.buffer.duration > 0 ? currentOffset() / current.buffer.duration : 0;
    drawWaveform(canvas, current.peaks, ratio, {
      pulse: playingRef.current ? Math.sin(performance.now() / 110) : 0,
    });
  }, [currentOffset]);

  const stopSource = useCallback(() => {
    cancelAnimationFrame(rafLocalRef.current);
    const src = sourceRef.current;
    sourceRef.current = null;
    if (src) {
      src.onended = null;
      try {
        src.stop();
      } catch {
        /* already stopped */
      }
      src.disconnect();
    }
  }, []);

  const tick = useCallback(() => {
    const ctx = localCtxRef.current;
    const current = localAudioRef.current;
    if (!ctx || !current) return;
    const elapsed = offsetRef.current + (ctx.currentTime - startCtxTimeRef.current);
    const clamped = Math.min(current.buffer.duration, Math.max(0, elapsed));
    setCurrentTime(clamped);
    if (clamped >= current.buffer.duration) {
      offsetRef.current = 0;
      return;
    }
    rafLocalRef.current = requestAnimationFrame(tick);
  }, []);

  const startLocalAt = useCallback(
    (position: number) => {
      const ctx = localCtxRef.current;
      const current = localAudioRef.current;
      if (!ctx || !current) return;
      const buffer = current.buffer;
      let start = Math.max(0, Math.min(position, buffer.duration));
      if (start >= buffer.duration - 0.01) start = 0;
      stopSource();
      const src = ctx.createBufferSource();
      src.buffer = buffer;
      src.connect(ctx.destination);
      sourceRef.current = src;
      offsetRef.current = start;
      startCtxTimeRef.current = ctx.currentTime;
      src.onended = () => {
        if (sourceRef.current !== src) return;
        sourceRef.current = null;
        playingRef.current = false;
        offsetRef.current = 0;
        setPlaying(false);
        setCurrentTime(0);
      };
      src.start(0, start);
      void ctx.resume().catch(() => undefined);
      playingRef.current = true;
      setCurrentTime(start);
      setPlaying(true);
      cancelAnimationFrame(rafLocalRef.current);
      rafLocalRef.current = requestAnimationFrame(tick);
    },
    [stopSource, tick],
  );

  const pauseLocal = useCallback(() => {
    const position = currentOffset();
    offsetRef.current = position;
    setCurrentTime(position);
    playingRef.current = false;
    stopSource();
    setPlaying(false);
  }, [currentOffset, stopSource]);

  const seekLocal = useCallback(
    (position: number) => {
      const current = localAudioRef.current;
      if (!current) return;
      const target = Math.max(0, Math.min(position, current.buffer.duration));
      if (playingRef.current) {
        startLocalAt(target);
      } else {
        offsetRef.current = target;
        setCurrentTime(target);
        redrawLocal();
      }
    },
    [redrawLocal, startLocalAt],
  );

  const toggleLocalPlay = () => {
    if (playingRef.current) {
      pauseLocal();
    } else {
      startLocalAt(offsetRef.current);
    }
  };

  useEffect(() => {
    if (source === 'local') redrawLocal();
  }, [audio, currentTime, source, redrawLocal]);

  /* ------------------------------ Link playback ----------------------------- */

  const drawLinkFrame = useCallback(() => {
    const canvas = canvasLinkRef.current;
    const heights = heightsRef.current;
    if (!canvas || heights.length === 0) return;
    const el = linkAudioRef.current;
    const dur = linkDurationRef.current > 0 ? linkDurationRef.current : 0;
    const time = el && dur > 0 ? Math.min(dur, el.currentTime || 0) : linkTimeRef.current;
    const isPlaying = Boolean(el && !el.paused && !el.ended);
    drawBars(canvas, heights, dur > 0 ? time / dur : 0, {
      pulse: isPlaying ? Math.sin(performance.now() / 110) : 0,
    });
  }, []);

  const resizeLinkHeights = useCallback(() => {
    const bars = barsForCanvas(canvasLinkRef.current);
    if (heightsRef.current.length !== bars) heightsRef.current = baselineHeights(bars);
  }, []);

  const linkLoop = useCallback(() => {
    const canvas = canvasLinkRef.current;
    const heights = heightsRef.current;
    const el = linkAudioRef.current;
    const isPlaying = Boolean(el && !el.paused && !el.ended);

    if (canvas && heights.length > 0) {
      const analyser = analyserRef.current;
      const freq = freqRef.current;
      if (isPlaying && analyser && freq) analyser.getByteFrequencyData(freq);
      const count = heights.length;
      const usable = freq ? Math.min(freq.length - 1, 96) : 0;
      for (let i = 0; i < count; i += 1) {
        let target: number;
        if (isPlaying && freq && usable > 0) {
          // Mirror the spectrum around the center: bass in the middle, highs at the edges.
          const d = Math.abs(i - (count - 1) / 2) / ((count - 1) / 2 || 1);
          const bin = Math.min(usable, Math.floor(Math.pow(d, 0.85) * usable));
          target = 0.05 + Math.pow(freq[bin] / 255, 1.15) * 0.95;
        } else {
          const t = (i / count) * Math.PI * 2;
          target = 0.1 + 0.16 * Math.abs(Math.sin(t * 3.1 + 0.6) * Math.cos(t * 1.7));
        }
        heights[i] += (target - heights[i]) * (isPlaying ? 0.28 : 0.12);
      }
    }

    if (el) {
      const t = Number.isFinite(el.currentTime) ? el.currentTime : 0;
      linkTimeRef.current = t;
      setLinkTime(t);
    }
    drawLinkFrame();

    if (isPlaying) {
      linkDecayRef.current = 18;
      rafLinkRef.current = requestAnimationFrame(linkLoop);
    } else if (linkDecayRef.current > 0) {
      linkDecayRef.current -= 1;
      rafLinkRef.current = requestAnimationFrame(linkLoop);
    } else {
      rafLinkRef.current = 0;
    }
  }, [drawLinkFrame]);

  const kickLinkLoop = useCallback(() => {
    if (!rafLinkRef.current) rafLinkRef.current = requestAnimationFrame(linkLoop);
  }, [linkLoop]);

  const stopLinkLoop = useCallback(() => {
    cancelAnimationFrame(rafLinkRef.current);
    rafLinkRef.current = 0;
  }, []);

  // Reset the stream graph whenever the audio source changes (or the section unmounts).
  useEffect(() => {
    if (source !== 'link' || !linkSrc) return;
    stopLinkLoop();
    setLinkPlaying(false);
    setLinkTime(0);
    setLinkDuration(0);
    linkTimeRef.current = 0;
    linkDurationRef.current = 0;
    linkDecayRef.current = 0;
    heightsRef.current = new Float32Array(0);
    resizeLinkHeights();
    drawLinkFrame();
    kickLinkLoop();

    return () => {
      stopLinkLoop();
      const ctx = linkCtxRef.current;
      linkCtxRef.current = null;
      analyserRef.current = null;
      freqRef.current = null;
      if (ctx) void ctx.close().catch(() => undefined);
    };
  }, [linkSrc, source, stopLinkLoop, resizeLinkHeights, drawLinkFrame, kickLinkLoop]);

  // Resize: keep both canvases sharp.
  useEffect(() => {
    const onResize = () => {
      if (source === 'local') redrawLocal();
      if (source === 'link' && linkSrcRef.current) {
        resizeLinkHeights();
        drawLinkFrame();
      }
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [source, redrawLocal, resizeLinkHeights, drawLinkFrame]);

  // Unmount cleanup for local graph + loops.
  useEffect(() => {
    return () => {
      cancelAnimationFrame(rafLocalRef.current);
      cancelAnimationFrame(rafLinkRef.current);
      const src = sourceRef.current;
      sourceRef.current = null;
      if (src) {
        src.onended = null;
        try {
          src.stop();
        } catch {
          /* already stopped */
        }
        src.disconnect();
      }
      const localCtx = localCtxRef.current;
      localCtxRef.current = null;
      if (localCtx) void localCtx.close().catch(() => undefined);
      const linkCtx = linkCtxRef.current;
      linkCtxRef.current = null;
      if (linkCtx) void linkCtx.close().catch(() => undefined);
    };
  }, []);

  const ensureLinkGraph = async (): Promise<HTMLAudioElement> => {
    const el = linkAudioRef.current;
    if (!el) throw new Error('Pemutar audio belum siap. Tunggu stream selesai dimuat lalu coba lagi.');
    if (!linkCtxRef.current) {
      const ctx = new AudioContext();
      const node = ctx.createMediaElementSource(el);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.78;
      node.connect(analyser);
      analyser.connect(ctx.destination);
      linkCtxRef.current = ctx;
      analyserRef.current = analyser;
      freqRef.current = new Uint8Array(analyser.frequencyBinCount);
    }
    if (linkCtxRef.current.state === 'suspended') await linkCtxRef.current.resume();
    return el;
  };

  const toggleLinkPlay = async () => {
    const el = linkAudioRef.current;
    if (!el) return;
    setError('');
    try {
      if (!el.paused) {
        el.pause();
        return;
      }
      const ready = await ensureLinkGraph();
      if (ready.ended || (Number.isFinite(ready.duration) && ready.currentTime >= ready.duration - 0.02)) {
        ready.currentTime = 0;
      }
      await ready.play();
    } catch {
      setLinkPlaying(false);
      setError('Audio stream tidak dapat diputar di browser ini. Coba Download MP3 atau gunakan mode Ekstrak Video Lokal.');
    }
  };

  const seekLink = (position: number) => {
    const el = linkAudioRef.current;
    const dur = linkDurationRef.current;
    if (!el || !(dur > 0)) return;
    const target = Math.max(0, Math.min(position, dur));
    try {
      el.currentTime = target;
    } catch {
      /* stream not seekable yet — keep playing from current position */
    }
    linkTimeRef.current = target;
    setLinkTime(target);
    kickLinkLoop();
  };

  const ratioFromPointer = (event: ReactPointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    if (rect.width === 0) return 0;
    return clamp((event.clientX - rect.left) / rect.width, 0, 1);
  };

  /* --------------------------------- Actions -------------------------------- */

  const handlePaste = async () => {
    setError('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError('Papan klip kosong. Salin tautan TikTok terlebih dahulu.');
        return;
      }
      setUrl((clip.trim().split(/\s+/)[0] ?? '').trim());
    } catch {
      setError('Akses papan klip ditolak browser. Tempel tautan secara manual dengan Ctrl+V.');
    }
  };

  const handleResolve = async () => {
    setError('');
    const target = url.trim();
    if (!isTikTokUrl(target)) {
      setError('Tautan TikTok tidak valid. Gunakan tautan video publik dari tiktok.com atau vt.tiktok.com.');
      return;
    }
    setResolving(true);
    setData(null);
    try {
      const response = await resolveTikTok(target);
      if (!response.ok) {
        throw new Error(response.error ?? 'Audio tidak dapat diambil dari tautan ini.');
      }
      setData(response);
    } catch (err) {
      setError(errorMessage(err, 'Audio tidak dapat diambil. Pastikan video bersifat publik lalu coba lagi.'));
    } finally {
      setResolving(false);
    }
  };

  const downloadTikTokMp3 = () => {
    if (!data || !data.musicUrl) return;
    addHistory({
      tool: 'audio',
      title: data.musicTitle || data.title || 'Audio TikTok',
      summary: `MP3 · ${formatDuration(data.durationSec ?? 0)} · ${data.author || 'Kreator tidak diketahui'}`,
      link: url.trim(),
    });
  };

  const handleLocalFile = async (file: File) => {
    setError('');
    if (!ACCEPTED_VIDEO.includes(file.type.split(';')[0].trim())) {
      setError('Format tidak didukung. Gunakan video MP4, MOV, atau WebM yang memiliki trek audio.');
      return;
    }
    pauseLocal();
    setDecoding(true);
    try {
      const raw = await file.arrayBuffer();
      const ctx = new AudioContext();
      let decoded: AudioBuffer;
      try {
        decoded = await ctx.decodeAudioData(raw.slice(0));
      } catch {
        await ctx.close().catch(() => undefined);
        throw new Error('Trek audio tidak dapat didekode dari berkas ini. Coba MP4 (AAC) atau WebM (Opus).');
      }

      const previous = localCtxRef.current;
      localCtxRef.current = ctx;
      if (previous) void previous.close().catch(() => undefined);

      offsetRef.current = 0;
      const loaded: LoadedAudio = {
        buffer: decoded,
        peaks: computePeaks(decoded, 900),
        name: file.name,
        sourceSize: file.size,
      };
      localAudioRef.current = loaded;
      setAudio(loaded);
      setDuration(decoded.duration);
      setCurrentTime(0);
      playingRef.current = false;
      setPlaying(false);
    } catch (err) {
      setError(errorMessage(err, 'Audio dari video ini tidak dapat dibaca. Coba berkas lain.'));
    } finally {
      setDecoding(false);
    }
  };

  const downloadWav = () => {
    const current = localAudioRef.current;
    if (!current) return;
    setEncoding(true);
    setError('');
    window.setTimeout(() => {
      try {
        const blob = encodeWav(current.buffer);
        const base = sanitizeFilename(current.name.replace(/\.[^.]+$/, ''), 'audio');
        downloadBlob(blob, `${base}-editcher.wav`);
        addHistory({
          tool: 'audio',
          title: current.name,
          summary: `WAV 16-bit PCM · ${current.buffer.sampleRate} Hz · ${formatDuration(current.buffer.duration)} · ${formatBytes(blob.size)}`,
        });
      } catch (err) {
        setError(errorMessage(err, 'WAV gagal dienkode. Coba video yang lebih pendek.'));
      } finally {
        setEncoding(false);
      }
    }, 40);
  };

  return (
    <Panel className="space-y-4 p-4 sm:p-5">
      <Segmented<Source>
        label="Sumber audio"
        value={source}
        onChange={(next) => {
          setSource(next);
          setError('');
        }}
        options={[
          { value: 'link', label: 'Link TikTok' },
          { value: 'local', label: 'Ekstrak Video Lokal' },
        ]}
      />

      {source === 'link' ? (
        <div className="space-y-4">
          <div>
            <label htmlFor="audio-url" className="block text-sm font-medium text-ink">
              Tautan video TikTok
            </label>
            <div className="mt-2 flex flex-col gap-2 lg:flex-row">
              <div className="relative min-w-0 flex-1">
                <Link2
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
                />
                <input
                  id="audio-url"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  placeholder="https://www.tiktok.com/@kreator/video/..."
                  value={url}
                  onChange={(event) => setUrl(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && !resolving) void handleResolve();
                  }}
                  className="h-11 w-full rounded-xl border border-line bg-obsidian/70 pl-9 pr-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-accent/70"
                />
              </div>
              <div className="flex flex-wrap gap-2">
                <Button icon={<ClipboardPaste className="size-4" />} onClick={() => void handlePaste()}>
                  Tempel
                </Button>
                <Button
                  variant="primary"
                  loading={resolving}
                  disabled={resolving || !url.trim()}
                  icon={<Search className="size-4" />}
                  onClick={() => void handleResolve()}
                >
                  Ambil Audio
                </Button>
              </div>
            </div>
          </div>

          {!data ? (
            <EmptyState
              icon={<Music4 className="size-5" />}
              title="Belum ada audio dimuat"
              description="Masukkan tautan video TikTok publik lalu tekan Ambil Audio. Waveform, tombol Putar / Jeda, dan Download MP3 akan muncul di sini."
            />
          ) : !linkSrc ? (
            <Alert
              tone="warn"
              action={
                <Button className="px-3.5 text-xs" onClick={() => setSource('local')}>
                  Ekstrak Video Lokal
                </Button>
              }
            >
              Audio asli tidak tersedia untuk video ini. Coba video lain, atau ekstrak audio dari video lokal.
            </Alert>
          ) : (
            <div className="space-y-4 border-t border-line pt-4">
              <div className="flex items-center gap-3.5">
                {data.coverUrl ? (
                  <img
                    src={data.coverUrl}
                    alt={`Sampul video: ${tiktokTitle}`}
                    className="h-16 w-12 shrink-0 rounded-lg border border-line object-cover"
                    loading="lazy"
                  />
                ) : null}
                <div className="min-w-0">
                  <h2 className="truncate font-display text-base font-semibold text-ink">{tiktokTitle}</h2>
                  <p className="truncate text-sm text-ink-muted">
                    {data.musicAuthor || data.author || 'Kreator tidak diketahui'}
                  </p>
                  <p className="num mt-0.5 text-xs text-ink-faint">
                    Durasi video {formatDuration(data.durationSec ?? 0)} · stream lewat proxy Editcher
                  </p>
                </div>
              </div>

              <audio
                key={linkSrc}
                ref={linkAudioRef}
                src={linkSrc}
                preload="metadata"
                className="hidden"
                onLoadedMetadata={(event) => {
                  const d = event.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    linkDurationRef.current = d;
                    setLinkDuration(d);
                  }
                  kickLinkLoop();
                }}
                onDurationChange={(event) => {
                  const d = event.currentTarget.duration;
                  if (Number.isFinite(d) && d > 0) {
                    linkDurationRef.current = d;
                    setLinkDuration(d);
                  }
                }}
                onPlay={() => {
                  setLinkPlaying(true);
                  kickLinkLoop();
                }}
                onPause={() => {
                  setLinkPlaying(false);
                  kickLinkLoop();
                }}
                onEnded={() => {
                  setLinkPlaying(false);
                  linkTimeRef.current = 0;
                  setLinkTime(0);
                  if (linkAudioRef.current) linkAudioRef.current.currentTime = 0;
                  kickLinkLoop();
                }}
                onError={() => {
                  setLinkPlaying(false);
                  setError('Stream audio gagal dimuat lewat proxy. Coba Download MP3 atau gunakan video lokal.');
                }}
              />

              <div className="space-y-3 rounded-xl border border-line bg-obsidian/45 p-3.5">
                <canvas
                  ref={canvasLinkRef}
                  role="slider"
                  aria-label="Posisi pemutaran audio pada waveform"
                  aria-valuemin={0}
                  aria-valuemax={Math.round(linkDuration)}
                  aria-valuenow={Math.round(linkDuration > 0 ? clamp(linkTime, 0, linkDuration) : 0)}
                  aria-valuetext={`${formatDuration(linkTime)} dari ${formatDuration(linkDuration)}`}
                  tabIndex={0}
                  onPointerDown={(event) => {
                    event.currentTarget.setPointerCapture(event.pointerId);
                    seekLink(ratioFromPointer(event) * linkDurationRef.current);
                  }}
                  onPointerMove={(event) => {
                    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                      seekLink(ratioFromPointer(event) * linkDurationRef.current);
                    }
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') seekLink(linkTimeRef.current - 2);
                    if (event.key === 'ArrowRight') seekLink(linkTimeRef.current + 2);
                    if (event.key === ' ' || event.key === 'Enter') {
                      event.preventDefault();
                      void toggleLinkPlay();
                    }
                  }}
                  className="block h-28 w-full cursor-pointer touch-none rounded-lg sm:h-32"
                />
                <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                  <Button
                    variant="primary"
                    icon={linkPlaying ? <Pause className="size-4" /> : <Play className="size-4" />}
                    onClick={() => void toggleLinkPlay()}
                  >
                    {linkPlaying ? 'Jeda' : 'Putar'}
                  </Button>
                  <span className="num text-sm text-ink-muted">
                    {formatDuration(linkTime)} / {formatDuration(linkDuration)}
                  </span>
                  <span className="text-xs text-ink-faint">Klik waveform untuk seek posisi audio</span>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                <LinkButton
                  href={proxyUrl(data.musicUrl ?? '', `${tiktokBase}-editcher.mp3`, 'download')}
                  download={`${tiktokBase}-editcher.mp3`}
                  icon={<Download className="size-4" />}
                  onClick={downloadTikTokMp3}
                >
                  Download MP3
                </LinkButton>
                <span className="text-xs leading-relaxed text-ink-faint">
                  Dialirkan lewat proxy Editcher dengan nama berkas yang sudah dibersihkan.
                </span>
              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="min-w-0 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink">Waveform Interaktif</h2>
              {audio ? (
                <span className="num text-sm text-ink-muted">
                  {formatDuration(currentTime)} / {formatDuration(duration)}
                </span>
              ) : null}
            </div>

            {!audio ? (
              <EmptyState
                icon={<AudioLines className="size-5" />}
                title="Belum ada audio diekstrak"
                description="Unggah video MP4, MOV, atau WebM di panel sebelah. Browser akan mendekode trek audio memakai AudioContext lalu menampilkan waveform-nya di sini."
              />
            ) : (
              <div className="space-y-4">
                <div className="space-y-3 rounded-xl border border-line bg-obsidian/45 p-3.5">
                  <canvas
                    ref={canvasLocalRef}
                    role="slider"
                    aria-label="Posisi pemutaran audio pada waveform"
                    aria-valuemin={0}
                    aria-valuemax={Math.round(duration)}
                    aria-valuenow={Math.round(currentTime)}
                    aria-valuetext={`${formatDuration(currentTime)} dari ${formatDuration(duration)}`}
                    tabIndex={0}
                    onPointerDown={(event) => {
                      event.currentTarget.setPointerCapture(event.pointerId);
                      seekLocal(ratioFromPointer(event) * duration);
                    }}
                    onPointerMove={(event) => {
                      if (event.currentTarget.hasPointerCapture(event.pointerId)) {
                        seekLocal(ratioFromPointer(event) * duration);
                      }
                    }}
                    onKeyDown={(event) => {
                      if (event.key === 'ArrowLeft') seekLocal(currentOffset() - 2);
                      if (event.key === 'ArrowRight') seekLocal(currentOffset() + 2);
                      if (event.key === ' ' || event.key === 'Enter') {
                        event.preventDefault();
                        toggleLocalPlay();
                      }
                    }}
                    className="block h-28 w-full cursor-pointer touch-none rounded-lg sm:h-32"
                  />
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                    <Button
                      variant="primary"
                      icon={playing ? <Pause className="size-4" /> : <Play className="size-4" />}
                      onClick={toggleLocalPlay}
                    >
                      {playing ? 'Jeda' : 'Putar'}
                    </Button>
                    <span className="num text-sm text-ink-muted">
                      {formatDuration(currentTime)} / {formatDuration(duration)}
                    </span>
                    <span className="num text-xs text-ink-faint">
                      {audio.buffer.sampleRate} Hz · {audio.buffer.numberOfChannels} kanal · klik waveform untuk seek
                    </span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
                  <div className="min-w-0">
                    <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Berkas</dt>
                    <dd className="mt-0.5 truncate text-sm text-ink">{audio.name}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Durasi</dt>
                    <dd className="num mt-0.5 text-sm text-ink">{formatDuration(duration)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Ukuran sumber</dt>
                    <dd className="num mt-0.5 text-sm text-ink">{formatBytes(audio.sourceSize)}</dd>
                  </div>
                  <div>
                    <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Estimasi WAV</dt>
                    <dd className="num mt-0.5 text-sm text-ink">
                      {formatBytes(audio.buffer.length * Math.min(2, audio.buffer.numberOfChannels) * 2 + 44)}
                    </dd>
                  </div>
                </dl>

                <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
                  <Button
                    variant="primary"
                    loading={encoding}
                    icon={<Download className="size-4" />}
                    onClick={downloadWav}
                  >
                    Download Audio WAV
                  </Button>
                  <Notice>WAV 16-bit PCM ber-header RIFF valid, tanpa library eksternal.</Notice>
                </div>
              </div>
            )}
          </div>

          <div className="min-w-0 space-y-4">
            <h2 className="font-display text-base font-semibold text-ink">Video Lokal</h2>
            <Dropzone
              accept="video/mp4,video/quicktime,video/webm"
              title="Tarik video ke sini atau pilih berkas"
              hint="MP4, MOV, atau WebM dengan trek audio"
              disabled={decoding}
              onFile={(file) => void handleLocalFile(file)}
            />
            {decoding ? (
              <p role="status" className="flex items-center gap-2 text-sm text-ink-muted">
                <UploadCloud aria-hidden className="size-4 animate-pulse text-emerald-bright" />
                Mendekode audio di browser…
              </p>
            ) : (
              <Notice>
                Audio didekode di browser lalu diekspor sebagai WAV 16-bit — bukan MP3. Gunakan konverter favoritmu
                bila butuh format MP3.
              </Notice>
            )}
          </div>
        </div>
      )}

      {error ? <Alert tone="error">{error}</Alert> : null}
      {source === 'link' && !data ? (
        <Notice>Hanya untuk video TikTok publik. Jika resolver gagal, coba lagi beberapa saat lagi atau gunakan video lokal.</Notice>
      ) : null}
    </Panel>
  );
}
