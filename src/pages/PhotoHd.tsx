import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';
import { ChevronsLeftRight, Download, ImagePlus, Loader2, RefreshCw, Sparkles } from 'lucide-react';
import { Alert, Button, Dropzone, EmptyState, Notice, PageHeader, Panel, Segmented, Slider } from '../components/ui';
import {
  canvasToImageBlob,
  createSamplePhoto,
  makeThumbnail,
  processPhoto,
  type PhotoResult,
  type PhotoSettings,
} from '../lib/image';
import { addHistory } from '../lib/storage';
import { clamp, downloadBlob, errorMessage, formatBytes, sanitizeFilename } from '../lib/utils';

interface SourceImage {
  file: File;
  url: string;
  width: number;
  height: number;
}

const ACCEPTED = ['image/jpeg', 'image/png', 'image/webp'];

export function PhotoHdPage() {
  const [source, setSource] = useState<SourceImage | null>(null);
  const [result, setResult] = useState<PhotoResult | null>(null);
  const [settings, setSettings] = useState<PhotoSettings>({
    scale: 2,
    sharpness: 65,
    clarity: 25,
    denoise: 18,
  });
  const [busy, setBusy] = useState(false);
  const [preparing, setPreparing] = useState(false);
  const [error, setError] = useState('');
  const [pos, setPos] = useState(50);
  const [jpgBusy, setJpgBusy] = useState(false);

  const runId = useRef(0);
  const sourceRef = useRef<SourceImage | null>(null);
  const resultRef = useRef<PhotoResult | null>(null);
  const loggedSource = useRef<SourceImage | null>(null);
  const settingsRef = useRef(settings);
  const viewportRef = useRef<HTMLDivElement>(null);

  sourceRef.current = source;
  resultRef.current = result;
  settingsRef.current = settings;

  useEffect(() => {
    return () => {
      runId.current += 1;
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      if (resultRef.current) URL.revokeObjectURL(resultRef.current.url);
    };
  }, []);

  const runProcess = useCallback(async (src: SourceImage, opts: PhotoSettings) => {
    const id = ++runId.current;
    setBusy(true);
    setError('');
    try {
      const next = await processPhoto(src.file, opts);
      if (id !== runId.current) {
        URL.revokeObjectURL(next.url);
        return;
      }
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return next;
      });
      setPos(50);

      if (loggedSource.current !== src) {
        loggedSource.current = src;
        let thumb: string | undefined;
        try {
          thumb = await makeThumbnail(next.blob, 160);
        } catch {
          thumb = undefined;
        }
        addHistory({
          tool: 'photo',
          title: src.file.name,
          summary: `${opts.scale}x · ${next.origWidth}×${next.origHeight} → ${next.width}×${next.height} px · ${formatBytes(next.blob.size)}`,
          thumb,
        });
      }
    } catch (err) {
      if (id === runId.current) {
        setError(errorMessage(err, 'Gambar tidak dapat diproses. Coba berkas lain atau turunkan skala.'));
      }
    } finally {
      if (id === runId.current) setBusy(false);
    }
  }, []);

  const initialRun = useRef(true);
  useEffect(() => {
    if (!source) return;
    const delay = initialRun.current ? 0 : 350;
    initialRun.current = false;
    const timer = window.setTimeout(() => {
      void runProcess(source, settingsRef.current);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [source, settings, runProcess]);

  const loadFile = async (file: File) => {
    setError('');
    if (!ACCEPTED.includes(file.type)) {
      setError('Format tidak didukung. Gunakan gambar JPG, PNG, atau WebP.');
      return;
    }
    setPreparing(true);
    const url = URL.createObjectURL(file);
    try {
      const dims = await readImageSize(url);
      if (sourceRef.current) URL.revokeObjectURL(sourceRef.current.url);
      runId.current += 1;
      setResult((prev) => {
        if (prev) URL.revokeObjectURL(prev.url);
        return null;
      });
      loggedSource.current = null;
      initialRun.current = true;
      setSource({ file, url, width: dims.width, height: dims.height });
    } catch {
      URL.revokeObjectURL(url);
      setError('Berkas gambar tidak dapat dibaca. Pastikan berkas tidak rusak.');
    } finally {
      setPreparing(false);
    }
  };

  const handleSample = async () => {
    setPreparing(true);
    setError('');
    try {
      const sample = await createSamplePhoto();
      await loadFile(sample);
    } catch (err) {
      setError(errorMessage(err, 'Foto sampel gagal dibuat di browser ini.'));
    } finally {
      setPreparing(false);
    }
  };

  const updateFromPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = viewportRef.current?.getBoundingClientRect();
    if (!rect || rect.width === 0) return;
    setPos(clamp(((event.clientX - rect.left) / rect.width) * 100, 0, 100));
  };

  const handlePointerDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    event.currentTarget.setPointerCapture(event.pointerId);
    updateFromPointer(event);
  };

  const handlePointerMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      updateFromPointer(event);
    }
  };

  const downloadPng = () => {
    if (!result || !source) return;
    const base = sanitizeFilename(source.file.name.replace(/\.[^.]+$/, ''), 'foto');
    downloadBlob(result.blob, `${base}-editcher-${settings.scale}x.png`);
  };

  const downloadJpg = async () => {
    if (!result || !source) return;
    setJpgBusy(true);
    setError('');
    try {
      const blob = await canvasToImageBlob(result.canvas, 'image/jpeg');
      const base = sanitizeFilename(source.file.name.replace(/\.[^.]+$/, ''), 'foto');
      downloadBlob(blob, `${base}-editcher-${settings.scale}x.jpg`);
    } catch (err) {
      setError(errorMessage(err, 'Berkas JPG tidak dapat dibuat. Coba unduh PNG.'));
    } finally {
      setJpgBusy(false);
    }
  };

  const aspect = source ? source.width / source.height : 16 / 9;

  return (
    <div className="ec-enter space-y-5">
      <PageHeader
        title="HD Foto"
        description="Upscale foto 2× / 4× dengan Denoise, Unsharp Mask, dan Clarity. Semua proses berjalan di browser kamu."
      />

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="min-w-0 overflow-hidden p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold text-ink">Perbandingan Burem vs Tajam</h2>
            {result && !busy ? (
              <span className="num text-xs text-ink-muted">
                {formatBytes(result.blob.size)} · PNG {result.width}×{result.height}
              </span>
            ) : null}
          </div>

          <div className="mt-4">
            {!source ? (
              <EmptyState
                icon={<ImagePlus className="size-5" />}
                title="Belum ada foto dimuat"
                description="Unggah foto JPG, PNG, atau WebP, atau tekan Gunakan Foto Sampel Buram untuk mencoba mesin upscale sekarang."
              />
            ) : (
              <div
                ref={viewportRef}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                className="relative mx-auto touch-none select-none overflow-hidden rounded-xl border border-line bg-obsidian"
                style={{ aspectRatio: `${source.width} / ${source.height}`, width: `min(100%, calc(64vh * ${aspect}))` }}
              >
                <span className="sr-only" id="compare-hint">
                  Geser garis vertikal untuk membandingkan foto asli yang buram dengan hasil yang tajam.
                </span>
                <img
                  src={source.url}
                  alt="Foto asli sebelum diproses"
                  draggable={false}
                  className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                />
                {result ? (
                  <img
                    src={result.url}
                    alt="Hasil foto tajam setelah diproses"
                    draggable={false}
                    className="pointer-events-none absolute inset-0 h-full w-full object-cover"
                    style={{ clipPath: `inset(0 0 0 ${pos}%)` }}
                  />
                ) : null}

                <span className="pointer-events-none absolute left-3 top-3 rounded-md border border-white/10 bg-obsidian/80 px-2.5 py-1 text-[11px] font-semibold text-ink">
                  Burem
                </span>
                <span className="pointer-events-none absolute right-3 top-3 rounded-md border border-emerald-accent/45 bg-obsidian/80 px-2.5 py-1 text-[11px] font-semibold text-emerald-bright">
                  Tajam
                </span>
                <span className="ec-gradient pointer-events-none absolute bottom-3 left-1/2 -translate-x-1/2 whitespace-nowrap rounded-full px-3 py-1 font-display text-[11px] font-bold tracking-wide text-obsidian shadow-[0_6px_20px_-6px_rgba(16,185,129,0.85)]">
                  Ultra HD {settings.scale}x
                </span>

                <div
                  role="slider"
                  aria-label="Posisi garis perbandingan"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(pos)}
                  aria-describedby="compare-hint"
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'ArrowLeft') setPos((value) => clamp(value - 4, 0, 100));
                    if (event.key === 'ArrowRight') setPos((value) => clamp(value + 4, 0, 100));
                  }}
                  className="absolute inset-y-0 z-10 w-11 -translate-x-1/2 cursor-ew-resize"
                  style={{ left: `${pos}%` }}
                >
                  <span
                    aria-hidden
                    className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-[linear-gradient(180deg,rgba(52,211,153,0.15),#34d399_35%,#22d3ee_72%,rgba(34,211,238,0.15))]"
                  />
                  <span
                    aria-hidden
                    className="ec-gradient absolute left-1/2 top-1/2 grid size-11 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full border-2 border-obsidian text-obsidian shadow-[0_0_0_3px_rgba(52,211,153,0.28),0_10px_30px_-6px_rgba(34,211,238,0.75)]"
                  >
                    <ChevronsLeftRight className="size-5" strokeWidth={2.5} />
                  </span>
                </div>

                {busy ? (
                  <div className="absolute inset-0 z-20 grid place-items-center bg-obsidian/55 backdrop-blur-[1px]">
                    <span className="flex items-center gap-2 rounded-lg border border-line bg-obsidian/90 px-3 py-2 text-sm text-ink">
                      <Loader2 aria-hidden className="size-4 animate-spin text-emerald-bright" />
                      Memproses {settings.scale}x…
                    </span>
                  </div>
                ) : null}
              </div>
            )}
          </div>

          {source ? (
            <dl className="mt-4 grid grid-cols-2 gap-4 border-t border-line pt-4 sm:grid-cols-4">
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Dimensi asli</dt>
                <dd className="num mt-0.5 text-sm text-ink">
                  {source.width}×{source.height} px
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Dimensi hasil</dt>
                <dd className="num mt-0.5 text-sm text-emerald-bright">
                  {result ? `${result.width}×${result.height} px` : '—'}
                </dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Berkas sumber</dt>
                <dd className="num mt-0.5 text-sm text-ink">{formatBytes(source.file.size)}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wide text-ink-faint">Berkas hasil</dt>
                <dd className="num mt-0.5 text-sm text-ink">
                  {result ? formatBytes(result.blob.size) : '—'}
                </dd>
              </div>
            </dl>
          ) : null}
        </Panel>

        <div className="min-w-0 space-y-5">
          <Panel className="space-y-4 p-4 sm:p-5">
            <h2 className="font-display text-base font-semibold text-ink">Sumber Foto</h2>
            <Dropzone
              accept="image/jpeg,image/png,image/webp"
              title="Tarik foto ke sini atau pilih berkas"
              hint="JPG, PNG, atau WebP · sisi terpanjang hasil dibatasi 3840 px"
              disabled={preparing || busy}
              onFile={(file) => void loadFile(file)}
            />
            <Button
              variant="secondary"
              className="w-full"
              loading={preparing}
              icon={<Sparkles className="size-4" />}
              onClick={() => void handleSample()}
            >
              Gunakan Foto Sampel Buram
            </Button>
            {source ? (
              <Notice>
                Berkas aktif: <span className="text-ink-muted">{source.file.name}</span>
              </Notice>
            ) : null}
          </Panel>

          <Panel className="space-y-4 p-4 sm:p-5">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-base font-semibold text-ink">Parameter</h2>
              {busy ? <Loader2 aria-hidden className="size-4 animate-spin text-emerald-bright" /> : null}
            </div>

            <div>
              <p className="mb-2 text-sm font-medium text-ink">Skala Upscale</p>
              <Segmented<PhotoSettings['scale']>
                label="Skala upscale"
                value={settings.scale}
                onChange={(scale) => setSettings((prev) => ({ ...prev, scale }))}
                options={[
                  { value: 2, label: 'Ultra HD 2x' },
                  { value: 4, label: 'Ultra HD 4x' },
                ]}
              />
            </div>

            <Slider
              label="Ketajaman / Sharpness"
              value={settings.sharpness}
              onChange={(sharpness) => setSettings((prev) => ({ ...prev, sharpness }))}
              hint="Unsharp Mask 3×3 pada piksel RGB, alpha dipertahankan."
            />
            <Slider
              label="Clarity"
              value={settings.clarity}
              onChange={(clarity) => setSettings((prev) => ({ ...prev, clarity }))}
              hint="Kontras lokal untuk mendorong midtone."
            />
            <Slider
              label="Denoise"
              value={settings.denoise}
              onChange={(denoise) => setSettings((prev) => ({ ...prev, denoise }))}
              hint="Penghalusan ringan sebelum penajaman agar noise kompresi tidak ikut tajam."
            />

            <div className="flex flex-wrap gap-2 border-t border-line pt-4">
              <Button
                variant="primary"
                className="flex-1"
                icon={<Download className="size-4" />}
                disabled={!result || busy}
                onClick={downloadPng}
              >
                Unduh PNG
              </Button>
              <Button
                className="flex-1"
                loading={jpgBusy}
                disabled={!result || busy}
                icon={<Download className="size-4" />}
                onClick={() => void downloadJpg()}
              >
                Unduh JPG
              </Button>
              <Button
                variant="ghost"
                className="w-full"
                icon={<RefreshCw className="size-4" />}
                disabled={!source || busy}
                onClick={() => {
                  if (source) void runProcess(source, settings);
                }}
              >
                Proses Ulang
              </Button>
            </div>

            {error ? <Alert tone="error">{error}</Alert> : null}
            <Notice>
              Setiap foto yang selesai diproses otomatis tercatat di Riwayat beserta thumbnail maksimal 160 px.
            </Notice>
          </Panel>
        </div>
      </div>
    </div>
  );
}

function readImageSize(url: string): Promise<{ width: number; height: number }> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve({ width: img.naturalWidth, height: img.naturalHeight });
    img.onerror = () => reject(new Error('decode-failed'));
    img.src = url;
  });
}
