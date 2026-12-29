import { useEffect, useMemo, useRef, useState } from 'react';
import { Ban, Clapperboard, Download, Film, Play, Sparkles } from 'lucide-react';
import { Alert, Button, Dropzone, EmptyState, Notice, PageHeader, Panel, ProgressBar, Segmented } from '../components/ui';
import { addHistory } from '../lib/storage';
import { downloadBlob, errorMessage, formatBytes, formatDuration, sanitizeFilename } from '../lib/utils';
import {
  BypassCancelledError,
  createSampleVideo,
  transcodeVideo,
  type BypassOptions,
  type BypassProgress,
  type BypassResult,
} from '../lib/video';

const ACCEPTED = ['video/mp4', 'video/quicktime', 'video/webm'];

interface SourceMeta {
  width: number;
  height: number;
  duration: number;
}

function even(value: number): number {
  const rounded = Math.round(value);
  return rounded % 2 === 0 ? rounded : rounded - 1;
}

export function BypassHdPage() {
  const [file, setFile] = useState<File | null>(null);
  const [sourceUrl, setSourceUrl] = useState('');
  const [sourceMeta, setSourceMeta] = useState<SourceMeta | null>(null);
  const [options, setOptions] = useState<BypassOptions>({
    resolution: 'vertical',
    sharpen: true,
    bitrateMbps: 12,
  });
  const [status, setStatus] = useState<'idle' | 'running' | 'done'>('idle');
  const [progress, setProgress] = useState<BypassProgress>({ percent: 0, currentTime: 0, duration: 0 });
  const [result, setResult] = useState<BypassResult | null>(null);
  const [error, setError] = useState('');
  const [sampling, setSampling] = useState(false);
  const [samplePercent, setSamplePercent] = useState(0);

  const abortRef = useRef<AbortController | null>(null);
  const fileRef = useRef<File | null>(null);
  const sourceUrlRef = useRef('');
  const resultRef = useRef<BypassResult | null>(null);

  fileRef.current = file;
  sourceUrlRef.current = sourceUrl;
  resultRef.current = result;

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
      if (sourceUrlRef.current) URL.revokeObjectURL(sourceUrlRef.current);
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    };
  }, []);

  const resetResult = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });
    setStatus('idle');
    setProgress({ percent: 0, currentTime: 0, duration: 0 });
  };

  const loadFile = (next: File) => {
    setError('');
    if (!ACCEPTED.includes(next.type.split(';')[0].trim())) {
      setError('Format tidak didukung. Gunakan video MP4, MOV, atau WebM.');
      return;
    }
    resetResult();
    setSourceMeta(null);
    setFile(next);
    setSourceUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      return URL.createObjectURL(next);
    });
  };

  const handleSample = async () => {
    setError('');
    setSampling(true);
    setSamplePercent(0);
    try {
      const sample = await createSampleVideo((percent) => setSamplePercent(percent));
      loadFile(sample);
    } catch (err) {
      setError(errorMessage(err, 'Video sampel gagal dibuat di browser ini.'));
    } finally {
      setSampling(false);
    }
  };

  const handleProcess = async () => {
    if (!file) return;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setError('');
    setStatus('running');
    setProgress({ percent: 0, currentTime: 0, duration: 0 });
    setResult((prev) => {
      if (prev) URL.revokeObjectURL(prev.url);
      return null;
    });

    try {
      const res = await transcodeVideo(file, options, setProgress, controller.signal);
      if (controller.signal.aborted) {
        URL.revokeObjectURL(res.url);
        return;
      }
      setResult(res);
      setStatus('done');
      addHistory({
        tool: 'bypass',
        title: file.name,
        summary: `${res.width}×${res.height} · 60FPS · ${options.bitrateMbps} Mbps · ${formatBytes(res.blob.size)}`,
      });
    } catch (err) {
      if (err instanceof BypassCancelledError) {
        setStatus('idle');
        setProgress({ percent: 0, currentTime: 0, duration: 0 });
      } else {
        setError(errorMessage(err, 'Proses re-encoding gagal. Coba video lain dengan codec H.264 atau WebM.'));
        setStatus('idle');
      }
    }
  };

  const cancel = () => {
    abortRef.current?.abort();
  };

  const firstOutput = result?.mime.includes('mp4') ? 'mp4' : 'webm';

  const outDims = useMemo(() => {
    if (options.resolution === 'vertical') return { width: 1080, height: 1920 };
    if (!sourceMeta) return null;
    const longest = Math.max(sourceMeta.width, sourceMeta.height, 1);
    const scale = Math.min(1, 1920 / longest);
    return {
      width: Math.max(2, even(sourceMeta.width * scale)),
      height: Math.max(2, even(sourceMeta.height * scale)),
    };
  }, [options.resolution, sourceMeta]);

  const targetMeta = `${outDims ? Math.min(outDims.width, outDims.height) : 1080}p · 60fps`;

  return (
    <div className="ec-enter space-y-5">
      <PageHeader
        title="Bypass HD"
        description="Render ulang video ke 60FPS dengan bitrate tinggi agar tidak mudah rusak saat diunggah ke TikTok."
      />

      <div className="space-y-2">
        <div className="grid gap-3 md:grid-cols-2">
          <div className="rounded-2xl border border-white/10 bg-obsidian/40 p-4">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-display text-base font-semibold text-ink-muted">Burik</h2>
              <span className="num text-[10px] font-medium uppercase tracking-[0.14em] text-ink-faint">
                Sebelum
              </span>
            </div>
            <p className="num mt-2 text-lg font-semibold text-ink-muted">480p · Pecah</p>
            <p className="mt-1 text-xs text-ink-faint">Kompres TikTok Biasa</p>
          </div>
          <div className="rounded-2xl border border-emerald-accent/60 bg-emerald-accent/[0.08] p-4 shadow-[0_0_44px_-18px_rgba(52,211,153,0.85)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="ec-text-gradient font-display text-base font-bold">HD 60FPS</h2>
              <span className="num rounded-md border border-emerald-accent/40 bg-emerald-accent/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-emerald-bright">
                [OK] Sesudah
              </span>
            </div>
            <p className="num mt-2 text-lg font-semibold text-ink">{targetMeta}</p>
            <p className="mt-1 text-xs font-medium text-emerald-bright">Editcher Bypass HD</p>
          </div>
        </div>
        {sourceMeta ? (
          <p className="num text-xs text-ink-faint">
            Sumber video: {sourceMeta.width}×{sourceMeta.height} · {formatDuration(sourceMeta.duration)} → target{' '}
            {outDims ? `${outDims.width}×${outDims.height}` : 'mengikuti video'} · 60fps · {options.bitrateMbps} Mbps
          </p>
        ) : (
          <p className="num text-xs text-ink-faint">
            Muat video untuk melihat metadata sumber · target {outDims ? `${outDims.width}×${outDims.height}` : 'rasio asli'} ·
            60fps
          </p>
        )}
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="min-w-0 space-y-4 p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-ink">Pratinjau & Hasil</h2>
            {file ? <span className="min-w-0 truncate text-xs text-ink-muted">{file.name}</span> : null}
          </div>

          {!file ? (
            <EmptyState
              icon={<Film className="size-5" />}
              title="Belum ada video"
              description="Unggah video lokal MP4, MOV, atau WebM di panel kanan, atau tekan Buat Video Sampel untuk mencoba alur lengkapnya."
            />
          ) : result ? (
            <div className="space-y-3">
              <video
                key={result.url}
                src={result.url}
                controls
                playsInline
                className="mx-auto max-h-[60vh] w-auto max-w-full rounded-xl border border-line bg-obsidian"
              />
              <dl className="grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Resolusi</dt>
                  <dd className="num mt-0.5 text-sm text-ink">
                    {result.width}×{result.height}
                  </dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Target FPS</dt>
                  <dd className="num mt-0.5 text-sm text-ink">60</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Durasi</dt>
                  <dd className="num mt-0.5 text-sm text-ink">{formatDuration(result.duration)}</dd>
                </div>
                <div>
                  <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Ukuran hasil</dt>
                  <dd className="num mt-0.5 text-sm text-emerald-bright">{formatBytes(result.blob.size)}</dd>
                </div>
              </dl>
            </div>
          ) : (
            <div className="overflow-hidden rounded-xl border border-line bg-obsidian">
              <video
                key={sourceUrl}
                src={sourceUrl}
                controls
                playsInline
                preload="metadata"
                onLoadedMetadata={(event) => {
                  const video = event.currentTarget;
                  setSourceMeta({
                    width: video.videoWidth,
                    height: video.videoHeight,
                    duration: Number.isFinite(video.duration) ? video.duration : 0,
                  });
                }}
                className="mx-auto max-h-[60vh] w-auto max-w-full"
              />
              <p className="num border-t border-line px-3 py-2 text-xs text-ink-faint">
                Pratinjau sumber · {formatBytes(file.size)} · klik Proses Bypass HD untuk mulai render ulang.
              </p>
            </div>
          )}

          {status === 'running' ? (
            <div className="space-y-3 rounded-xl border border-line bg-obsidian/45 p-4">
              <ProgressBar value={progress.percent} label="Memproses Video HD..." />
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
                <span className="num">
                  {formatDuration(progress.currentTime)} / {formatDuration(progress.duration)} ·{' '}
                  {options.bitrateMbps} Mbps ·{' '}
                  {outDims ? `${outDims.width}×${outDims.height}` : 'rasio asli'}
                </span>
                <Button variant="danger" className="px-3 text-xs" icon={<Ban className="size-4" />} onClick={cancel}>
                  Batalkan
                </Button>
              </div>
            </div>
          ) : null}

          {error ? <Alert tone="error">{error}</Alert> : null}

          {result ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="primary"
                icon={<Download className="size-4" />}
                onClick={() => {
                  const base = sanitizeFilename((file?.name ?? 'video').replace(/\.[^.]+$/, ''), 'video');
                  downloadBlob(result.blob, `${base}-editcher-60fps.${firstOutput}`);
                }}
              >
                Unduh Video 60FPS
              </Button>
              <Button variant="ghost" icon={<Play className="size-4" />} onClick={() => void handleProcess()}>
                Render Ulang
              </Button>
            </div>
          ) : null}
        </Panel>

        <div className="min-w-0 space-y-5">
          <Panel className="space-y-4 p-4 sm:p-5">
            <h2 className="font-display text-base font-semibold text-ink">Sumber Video</h2>
            <Dropzone
              accept="video/mp4,video/quicktime,video/webm"
              title="Tarik video ke sini atau pilih berkas"
              hint="MP4, MOV, atau WebM · diproses lokal tanpa unggah"
              disabled={status === 'running' || sampling}
              onFile={loadFile}
            />
            <Button
              variant="secondary"
              className="w-full"
              loading={sampling}
              icon={<Sparkles className="size-4" />}
              onClick={() => void handleSample()}
            >
              Buat Video Sampel
            </Button>
            {sampling ? (
              <ProgressBar value={samplePercent} label="Membuat klip animasi 6 detik" />
            ) : (
              <Notice>Video sampel dibuat dari kanvas di browser: 720×1280, 6 detik, tanpa audio.</Notice>
            )}
          </Panel>

          <Panel className="space-y-5 p-4 sm:p-5">
            <h2 className="font-display text-base font-semibold text-ink">Konfigurasi Render</h2>

            <div>
              <p className="mb-2 text-sm font-medium text-ink">Target Resolusi</p>
              <Segmented<BypassOptions['resolution']>
                label="Target resolusi"
                value={options.resolution}
                onChange={(resolution) => setOptions((prev) => ({ ...prev, resolution }))}
                options={[
                  { value: 'vertical', label: '1080p Vertikal 9:16' },
                  { value: 'original', label: 'Rasio Asli' },
                ]}
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-ink">Pre-Sharpening</p>
              <Segmented<'on' | 'off'>
                label="Pre-sharpening"
                value={options.sharpen ? 'on' : 'off'}
                onChange={(value) => setOptions((prev) => ({ ...prev, sharpen: value === 'on' }))}
                options={[
                  { value: 'on', label: 'Aktif' },
                  { value: 'off', label: 'Mati' },
                ]}
              />
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-ink">Target Bitrate</p>
              <Segmented<'8' | '12'>
                label="Target bitrate"
                value={options.bitrateMbps === 8 ? '8' : '12'}
                onChange={(value) => setOptions((prev) => ({ ...prev, bitrateMbps: value === '8' ? 8 : 12 }))}
                options={[
                  { value: '8', label: '8 Mbps' },
                  { value: '12', label: '12 Mbps' },
                ]}
              />
            </div>

            <div className="border-t border-line pt-4">
              <Button
                variant="primary"
                className="w-full"
                loading={status === 'running'}
                disabled={!file || sampling || status === 'running'}
                icon={<Clapperboard className="size-4" />}
                onClick={() => void handleProcess()}
              >
                Proses Bypass HD
              </Button>
              <p className="mt-2 text-xs leading-relaxed text-ink-faint">
                Durasi proses mengikuti panjang video karena frame dirender real-time. Biarkan tab ini tetap
                terbuka; persentase dihitung dari waktu video saat ini.
              </p>
            </div>
          </Panel>
        </div>
      </div>
    </div>
  );
}
