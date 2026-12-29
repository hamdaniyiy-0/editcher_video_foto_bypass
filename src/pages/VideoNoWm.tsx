import { useEffect, useState } from 'react';
import { Check, ClipboardPaste, Copy, Download, Link2, Music4, Search, UserRound } from 'lucide-react';
import { Alert, Button, EmptyState, LinkButton, Notice, Panel } from '../components/ui';
import { isTikTokUrl, proxyUrl, resolveTikTok, type TikTokResolveResponse } from '../lib/api';
import { addHistory, takePendingLink } from '../lib/storage';
import { copyText, errorMessage, formatDuration, sanitizeFilename } from '../lib/utils';

export function VideoNoWm() {
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [data, setData] = useState<TikTokResolveResponse | null>(null);
  const [resolvedUrl, setResolvedUrl] = useState('');
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    const pending = takePendingLink();
    if (pending) setUrl(pending);
  }, []);

  const urlValid = isTikTokUrl(url);
  const fetched = Boolean(data) && urlValid && resolvedUrl === url.trim();
  const savedDone = fetched && saved;

  const steps = [
    { label: '1. Tempel Link', done: urlValid },
    { label: '2. Ambil Video HD', done: fetched },
    { label: '3. Simpan Tanpa Watermark', done: savedDone },
  ];

  const handlePaste = async () => {
    setError('');
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError('Papan klip kosong. Salin tautan TikTok terlebih dahulu.');
        return;
      }
      setUrl((clip.trim().split(/\s+/)[0] ?? '').trim());
      setSaved(false);
    } catch {
      setError('Akses papan klip ditolak browser. Tempel tautan secara manual dengan Ctrl+V.');
    }
  };

  const handleFetch = async () => {
    setError('');
    const target = url.trim();
    if (!isTikTokUrl(target)) {
      setError('Tautan TikTok tidak valid. Contoh: https://www.tiktok.com/@kreator/video/123... atau https://vt.tiktok.com/...');
      return;
    }
    setBusy(true);
    setData(null);
    setResolvedUrl('');
    setSaved(false);
    setCopied(false);
    try {
      const response = await resolveTikTok(target);
      if (!response.ok || !(response.hdPlayUrl || response.playUrl)) {
        throw new Error(response.error ?? 'Video tidak dapat diambil dari tautan ini.');
      }
      setData(response);
      setResolvedUrl(target);
    } catch (err) {
      setError(errorMessage(err, 'Video tidak dapat diambil. Pastikan video bersifat publik lalu coba lagi.'));
    } finally {
      setBusy(false);
    }
  };

  const title = data?.title?.trim() || 'Video TikTok';
  const baseName = sanitizeFilename(title, 'tiktok-video');
  // Preview prefers the H.264 stream; the HD file is often HEVC, which desktop browsers cannot play inline.
  const previewSource = data?.playUrl || data?.hdPlayUrl || '';
  const downloadSource = data?.hdPlayUrl || data?.playUrl || '';
  const previewSrc = data ? proxyUrl(previewSource, `${baseName}.mp4`, 'stream') : '';
  const downloadHref = data ? proxyUrl(downloadSource, `${baseName}-editcher-hd.mp4`, 'download') : '';

  const handleSave = () => {
    if (!data || saved) return;
    setSaved(true);
    addHistory({
      tool: 'video',
      title,
      summary: `${formatDuration(data.durationSec ?? 0)} · ${data.author || 'Kreator tidak diketahui'} · HD No WM`,
      link: resolvedUrl || url.trim(),
    });
  };

  const handleCopy = async () => {
    const ok = await copyText(title);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } else {
      setError('Judul tidak dapat disalin otomatis. Salin secara manual dari halaman ini.');
    }
  };

  return (
    <div className="space-y-5">
      <Panel className="space-y-4 p-4 sm:p-5">
        <div>
          <label htmlFor="video-url" className="block text-sm font-medium text-ink">
            Tautan video TikTok
          </label>
          <div className="mt-2 flex flex-col gap-2 lg:flex-row">
            <div className="relative min-w-0 flex-1">
              <Link2
                aria-hidden
                className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
              />
              <input
                id="video-url"
                type="url"
                inputMode="url"
                autoComplete="off"
                placeholder="https://vt.tiktok.com/..."
                value={url}
                onChange={(event) => {
                  setUrl(event.target.value);
                  setSaved(false);
                }}
                onKeyDown={(event) => {
                  if (event.key === 'Enter' && !busy) void handleFetch();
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
                loading={busy}
                disabled={busy || !url.trim()}
                icon={<Search className="size-4" />}
                onClick={() => void handleFetch()}
              >
                Ambil Video
              </Button>
            </div>
          </div>
        </div>

        <ol className="grid gap-2 sm:grid-cols-3" aria-label="Langkah download video" aria-live="polite">
          {steps.map((step) => (
            <li
              key={step.label}
              className={`flex min-h-11 items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition-colors ${
                step.done
                  ? 'border-emerald-accent/50 bg-emerald-accent/10 text-ink'
                  : 'border-line/60 bg-obsidian/35 text-ink-faint'
              }`}
            >
              <span
                className={`num shrink-0 whitespace-pre text-xs font-semibold ${
                  step.done ? 'text-emerald-bright' : 'text-ink-faint'
                }`}
              >
                {step.done ? '[OK]' : '[  ]'}
              </span>
              <span className="whitespace-nowrap">{step.label}</span>
            </li>
          ))}
        </ol>

        {error ? <Alert tone="error">{error}</Alert> : null}
        <Notice>
          Hanya untuk video publik. Video privat, region-locked, atau yang baru saja diunggah bisa gagal diambil —
          coba lagi beberapa saat lagi.
        </Notice>
      </Panel>

      <Panel className="p-4 sm:p-5">
        {!data ? (
          <EmptyState
            icon={<Download className="size-5" />}
            title="Belum ada video diambil"
            description={
              busy
                ? 'Sedang menghubungi resolver TikTok…'
                : 'Masukkan tautan TikTok di atas lalu tekan Ambil Video. Hasil akan muncul di sini lengkap dengan pratinjau, metadata kreator, dan tombol simpan HD tanpa watermark.'
            }
          />
        ) : (
          <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_280px]">
            <div className="min-w-0 space-y-3">
              <div className="overflow-hidden rounded-xl border border-line bg-obsidian">
                <video
                  key={previewSrc}
                  src={previewSrc}
                  poster={data.coverUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="mx-auto max-h-[65vh] w-auto max-w-full"
                />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <LinkButton
                  href={downloadHref}
                  download={`${baseName}-editcher-hd.mp4`}
                  icon={<Download className="size-4" />}
                  onClick={handleSave}
                >
                  Simpan Video HD (No WM)
                </LinkButton>
                <span className="text-xs leading-relaxed text-ink-faint">
                  Berkas MP4 · tanpa watermark · dialirkan lewat proxy Editcher
                </span>
              </div>
              <Notice>
                Pratinjau memakai stream H.264 dari server Editcher. Jika pemutar tidak kunjung memuat, coba tombol
                simpan di atas.
              </Notice>
            </div>

            <aside className="min-w-0 space-y-3">
              <div>
                <h2 className="font-display text-lg font-semibold leading-snug text-ink">{title}</h2>
                <p className="mt-1.5 flex items-center gap-1.5 text-sm text-ink-muted">
                  <UserRound aria-hidden className="size-4 shrink-0 text-emerald-bright" />
                  {data.author || 'Kreator tidak diketahui'}
                </p>
              </div>
              <dl className="space-y-2 border-t border-line pt-3 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-faint">Durasi</dt>
                  <dd className="num text-ink">{formatDuration(data.durationSec ?? 0)}</dd>
                </div>
                <div className="flex items-center justify-between gap-3">
                  <dt className="text-ink-faint">ID video</dt>
                  <dd className="num min-w-0 truncate text-ink">{data.id || '—'}</dd>
                </div>
                {data.musicTitle ? (
                  <div className="flex items-start justify-between gap-3">
                    <dt className="flex shrink-0 items-center gap-1.5 text-ink-faint">
                      <Music4 aria-hidden className="size-3.5" /> Audio
                    </dt>
                    <dd className="min-w-0 text-right text-ink">
                      {data.musicTitle}
                      {data.musicAuthor ? (
                        <span className="block text-xs text-ink-faint">{data.musicAuthor}</span>
                      ) : null}
                    </dd>
                  </div>
                ) : null}
              </dl>
              <Button
                variant="ghost"
                className="px-2.5 text-xs"
                icon={copied ? <Check className="size-4 text-emerald-bright" /> : <Copy className="size-4" />}
                onClick={() => void handleCopy()}
              >
                {copied ? 'Judul tersalin' : 'Salin Judul'}
              </Button>
            </aside>
          </div>
        )}
      </Panel>
    </div>
  );
}
