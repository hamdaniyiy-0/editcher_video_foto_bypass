import { Fragment, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  BookmarkCheck,
  BookmarkPlus,
  Check,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileCode2,
  Flame,
  History as HistoryIcon,
  Link2,
  Save,
  Search,
  Sparkles,
  TextCursorInput,
} from 'lucide-react';
import { Alert, Button, EmptyState, Panel, PageHeader, Segmented } from '../components/ui';
import { useToast } from '../components/Toast';
import { isSupportedLink, scanPresetLink, type ApiPreset } from '../lib/api';
import { CURATED_PRESETS, type CuratedPreset } from '../lib/catalog';
import {
  extractPresetsDetailed,
  normalizePresetUrl,
  type ExtractStats,
  type PresetResult,
  type PresetType,
} from '../lib/presetParser';
import { PLATFORM_LABEL, detectLinkPlatform, parseBpmFromNote } from '../lib/platform';
import { makeAmXml } from '../lib/presetXml';
import {
  HISTORY_EVENT,
  PRESET_PASTE_EVENT,
  SAVED_EVENT,
  addHistory,
  getHistory,
  getSavedPresets,
  savePreset,
  takePendingPresetUrl,
  updateSavedPreset,
  type HistoryEntry,
} from '../lib/storage';
import type { SavedPreset } from '../lib/presetXml';
import {
  copyText,
  downloadBlob,
  errorMessage,
  formatRelative,
  sanitizeFilename,
} from '../lib/utils';

type Mode = 'link' | 'text';

interface SourceInfo {
  kind: 'link' | 'text';
  title: string;
  author: string;
  platform: 'tiktok' | 'youtube' | 'other' | 'lokal';
  coverUrl: string;
  url: string;
}

const TYPE_META: Record<PresetType, { block: string; title: string }> = {
  '5MB': { block: '5MB', title: 'Preset Alight Motion 5MB' },
  XML: { block: 'XML', title: 'File Preset XML' },
  Drive: { block: 'DRV', title: 'Preset Alight Motion Drive' },
  CapCut: { block: 'CAP', title: 'Template CapCut' },
};

const EXAMPLES: Array<{ id: string; label: string; text: string }> = [
  {
    id: 'am5mb',
    label: 'Preset AM 5MB',
    text: `Preset Jedag Jedug 9:16 ukuran 5MB — ambil di https://alight.link/aBcDeFg123?utm_source=tiktok&utm_medium=bio
Backup cadangan: https://alight.link/aBcDeFg123?fbclid=IwAR0contoh (duplikat)
Velocity keren 60fps: https://alight.link/VelocityContoh99 (5MB, rasio 9:16)
Versi 1:1 untuk feed: https://alight.link/FeedSquare01`,
  },
  {
    id: 'xml',
    label: 'Preset XML',
    text: `Backup XML (Drive): https://drive.google.com/file/d/1EditcherContohFileXML/view?usp=sharing
Format XML tanpa watermark: https://mediafire.com/file/contohpreset/preset-shake.xml/file?utm_source=whatsapp
Cadangan XML lagi: https://www.mediafire.com/file/contohpreset/preset-shake.xml/file?fbclid=abc123 (duplikat)
File XML terbaru: https://files.contoh-editcher.id/preset/velocity-keren.xml?token=abc`,
  },
  {
    id: 'youtube',
    label: 'Deskripsi YouTube',
    text: `Assalamualaikum! Ini preset yang kalian cari 👇
Preset Jedag Jedug 9:16 ukuran 5MB — https://alight.link/aBcDeFg123?utm_source=youtube&utm_campaign=desc
Velocity keren 60fps (5MB, rasio 9:16): https://alight.link/VelocityContoh99?si=abc123
Backup XML (Drive): https://drive.google.com/file/d/1EditcherContohFileXML/view?usp=sharing
Format XML tanpa watermark: https://mediafire.com/file/contohpreset/preset-shake.xml/file
Versi 1:1 untuk feed: https://alight.link/FeedSquare01
CapCut template 16:9: https://www.capcut.com/template-detail/1234567890?utm_source=yt
Duplikat dari komentar: https://alight.link/aBcDeFg123?fbclid=xyz
Link sama tanpa www: https://www.capcut.com/template-detail/1234567890`,
  },
];

const POPULAR_IDS = ['cur_beat_switch', 'cur_hyper_zoom', 'cur_film_cc', 'cur_korean_type'];

function isDirectPresetHost(url: string): boolean {
  return /alight\.link|alightcreative\.com|capcut\.com/i.test(url);
}

function recentPresetHistory(): HistoryEntry[] {
  return getHistory()
    .filter((entry) => entry.tool === 'preset' && Boolean(entry.link))
    .slice(0, 3);
}

export function PresetSearchPage({ onOpenCatalog }: { onOpenCatalog?: (query?: string) => void }) {
  const { toast } = useToast();
  const [mode, setMode] = useState<Mode>('link');
  const [url, setUrl] = useState('');
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [elapsedMs, setElapsedMs] = useState(0);
  const [scanTimeMs, setScanTimeMs] = useState<number | null>(null);
  const [scanned, setScanned] = useState(false);
  const [results, setResults] = useState<PresetResult[]>([]);
  const [stats, setStats] = useState<ExtractStats | null>(null);
  const [source, setSource] = useState<SourceInfo | null>(null);
  const [warning, setWarning] = useState('');
  const [error, setError] = useState('');
  const [selectedUrl, setSelectedUrl] = useState('');
  const [noteDraft, setNoteDraft] = useState('');
  const [savedList, setSavedList] = useState<SavedPreset[]>(() => getSavedPresets());
  const [recent, setRecent] = useState<HistoryEntry[]>(() => recentPresetHistory());
  const [copiedKey, setCopiedKey] = useState('');

  const timerRef = useRef<number | null>(null);
  const savedRef = useRef(savedList);
  savedRef.current = savedList;

  const canScan = useMemo(() => url.trim().length > 0 && !busy, [url, busy]);
  const platform = mode === 'link' ? detectLinkPlatform(url) : null;
  const savedUrls = useMemo(() => new Set(savedList.map((item) => item.url)), [savedList]);
  const selected = useMemo(
    () => results.find((item) => item.url === selectedUrl) ?? results[0] ?? null,
    [results, selectedUrl],
  );
  const selectedSaved = selected ? savedList.find((item) => item.url === selected.url) ?? null : null;
  const popular = useMemo(
    () =>
      POPULAR_IDS.map((id) => CURATED_PRESETS.find((item) => item.id === id)).filter(
        (item): item is CuratedPreset => Boolean(item),
      ),
    [],
  );

  const stopTimer = () => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
  };

  useEffect(() => stopTimer, []);

  /* Refresh saved presets and "Baru Dipindai" whenever data changes elsewhere. */
  useEffect(() => {
    const refreshSaved = () => setSavedList(getSavedPresets());
    const refreshRecent = () => setRecent(recentPresetHistory());
    window.addEventListener(SAVED_EVENT, refreshSaved);
    window.addEventListener(HISTORY_EVENT, refreshRecent);
    return () => {
      window.removeEventListener(SAVED_EVENT, refreshSaved);
      window.removeEventListener(HISTORY_EVENT, refreshRecent);
    };
  }, []);

  /* Smart paste / reopen from Riwayat fills the URL field. */
  useEffect(() => {
    const applyPending = (event?: Event) => {
      const stored = takePendingPresetUrl();
      const link = (event as CustomEvent<string> | undefined)?.detail || stored;
      if (!link) return;
      setMode('link');
      setUrl(link);
      setError('');
      setWarning('');
      setScanned(false);
    };
    applyPending();
    window.addEventListener(PRESET_PASTE_EVENT, applyPending as EventListener);
    return () => window.removeEventListener(PRESET_PASTE_EVENT, applyPending as EventListener);
  }, []);

  const resetFeedback = () => {
    setError('');
    setWarning('');
  };

  const selectPreset = (preset: PresetResult) => {
    setSelectedUrl(preset.url);
    const existing = savedRef.current.find((item) => item.url === preset.url);
    setNoteDraft(existing ? existing.note || (existing.bpm ? `${existing.bpm} BPM` : '') : '');
  };

  const resetSelection = (presets: PresetResult[]) => {
    const first = presets[0] ?? null;
    setSelectedUrl(first?.url ?? '');
    if (!first) {
      setNoteDraft('');
      return;
    }
    const existing = savedRef.current.find((item) => item.url === first.url);
    setNoteDraft(existing ? existing.note || (existing.bpm ? `${existing.bpm} BPM` : '') : '');
  };

  const titleFor = (preset: PresetResult): string => {
    const contextTitle = source?.kind === 'link' ? (source.title ?? '').trim() : '';
    if (contextTitle.length >= 4 && contextTitle.length <= 70) return contextTitle;
    return `${TYPE_META[preset.type].title} ${preset.ratio}`;
  };

  const handlePaste = async () => {
    resetFeedback();
    try {
      const clip = await navigator.clipboard.readText();
      if (!clip.trim()) {
        setError('Papan klip kosong. Salin tautan video terlebih dahulu.');
        return;
      }
      setUrl(clip.trim().split(/\s+/)[0] ?? '');
    } catch {
      setError('Akses papan klip ditolak browser. Tempel tautan secara manual dengan Ctrl+V.');
    }
  };

  const handleScan = async () => {
    resetFeedback();
    const target = url.trim();
    if (!isSupportedLink(target)) {
      setError('Tautan tidak valid. Gunakan alamat lengkap yang diawali http:// atau https://.');
      return;
    }

    setBusy(true);
    setScanned(false);
    setResults([]);
    setStats(null);
    setSource(null);
    setScanTimeMs(null);
    setElapsedMs(0);
    const startedAt = performance.now();
    stopTimer();
    timerRef.current = window.setInterval(() => setElapsedMs(performance.now() - startedAt), 100);

    try {
      const response = await scanPresetLink(normalizePresetUrl(target));
      const took = typeof response.elapsedMs === 'number' ? response.elapsedMs : performance.now() - startedAt;
      setScanTimeMs(took);
      setElapsedMs(took);

      const presets: PresetResult[] = (response.presets as ApiPreset[]).map((item) => ({
        id: item.url,
        url: item.url,
        type: item.type,
        ratio: item.ratio,
        context: item.context,
      }));
      setResults(presets);
      resetSelection(presets);
      setScanned(true);
      setSource({
        kind: 'link',
        title: response.title || target,
        author: response.author || '',
        platform: response.platform,
        coverUrl: response.coverUrl || '',
        url: target,
      });
      if (response.warning) setWarning(response.warning);
      addHistory({
        tool: 'preset',
        title: response.title || target,
        summary: `${presets.length} preset · ${(took / 1000).toFixed(1)}s · ${response.platform}`,
        link: target,
      });
    } catch (err) {
      setError(errorMessage(err, 'Pemindaian gagal. Periksa koneksi lalu coba lagi beberapa saat lagi.'));
    } finally {
      stopTimer();
      setBusy(false);
    }
  };

  const runTextExtraction = (sourceText: string, label: string) => {
    const startedAt = performance.now();
    const { presets, stats: nextStats } = extractPresetsDetailed(sourceText);
    const took = performance.now() - startedAt;
    setResults(presets);
    resetSelection(presets);
    setStats(nextStats);
    setScanned(true);
    setScanTimeMs(took);
    setSource({
      kind: 'text',
      title: label,
      author: 'Browser',
      platform: 'lokal',
      coverUrl: '',
      url: '',
    });
    addHistory({
      tool: 'preset',
      title: label,
      summary: `${presets.length} preset · ${nextStats.duplicates} duplikat dibersihkan · lokal`,
    });
  };

  const handleExtractText = () => {
    resetFeedback();
    const sourceText = text.trim();
    if (!sourceText) {
      setError('Tempel deskripsi, komentar, atau bio video terlebih dahulu.');
      return;
    }
    runTextExtraction(sourceText, 'Tempel Deskripsi / Komentar');
  };

  const handleExample = (example: { label: string; text: string }) => {
    resetFeedback();
    setMode('text');
    setText(example.text);
    runTextExtraction(example.text, example.label);
  };

  const handleCopy = async (value: string, key: string) => {
    const ok = await copyText(value);
    if (ok) {
      setCopiedKey(key);
      window.setTimeout(() => setCopiedKey((current) => (current === key ? '' : current)), 1800);
      toast('Tautan disalin');
    } else {
      toast('Tautan gagal disalin otomatis. Salin secara manual dari daftar.', 'error');
    }
  };

  const handleSave = (preset: PresetResult, noteOverride?: string) => {
    const rawNote = (noteOverride ?? (selected?.url === preset.url ? noteDraft : '')).trim().slice(0, 280);
    const bpm = rawNote ? parseBpmFromNote(rawNote) : undefined;
    const existing = getSavedPresets().find((item) => item.url === preset.url);
    if (existing) {
      if ((existing.note ?? '') === rawNote && existing.bpm === bpm) {
        toast('Preset sudah ada di Katalog', 'info');
        return;
      }
      updateSavedPreset(existing.id, { note: rawNote || undefined, bpm });
      setSavedList(getSavedPresets());
      toast('Catatan preset diperbarui');
      return;
    }
    const ok = savePreset({
      title: titleFor(preset),
      author: source?.author?.trim() || 'Tidak diketahui',
      category: 'Simpanan',
      type: preset.type,
      ratio: preset.ratio,
      url: preset.url,
      note: rawNote || undefined,
      bpm,
    });
    setSavedList(getSavedPresets());
    if (ok) toast('Preset disimpan');
    else toast('Tautan ini sudah ada di Katalog', 'info');
  };

  const handleDownloadXml = (preset: PresetResult) => {
    try {
      const rawNote = (selected?.url === preset.url ? noteDraft : '').trim().slice(0, 280);
      const bpm = rawNote ? parseBpmFromNote(rawNote) : undefined;
      const title = titleFor(preset);
      const xml = makeAmXml({
        id: preset.id,
        title,
        author: source?.author?.trim() || 'Tidak diketahui',
        category: 'Simpanan',
        type: preset.type,
        ratio: preset.ratio,
        url: preset.url,
        bpm,
        note: rawNote || undefined,
      });
      downloadBlob(
        new Blob([xml], { type: 'application/xml;charset=utf-8' }),
        `${sanitizeFilename(title, 'preset')}.xml`,
      );
      toast('Template XML diunduh');
    } catch {
      toast('Template XML gagal dibuat. Coba lagi.', 'error');
    }
  };

  const openExternal = (link: string) => {
    window.open(link, '_blank', 'noopener,noreferrer');
  };

  const hasResults = results.length > 0;

  return (
    <div className="ec-enter space-y-6">
      <PageHeader title="Cari link preset" description="Tempel link TikTok / YouTube, preset auto ketemu." />

      <Panel className="space-y-5">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented<Mode>
            label="Mode pencarian preset"
            value={mode}
            onChange={(next) => {
              setMode(next);
              resetFeedback();
            }}
            options={[
              { value: 'link', label: 'Pindai Link' },
              { value: 'text', label: 'Tempel Deskripsi / Komentar' },
            ]}
          />
          <p className="text-xs leading-relaxed text-ink-faint">
            {mode === 'link'
              ? 'Mendukung TikTok, YouTube & Shorts.'
              : 'Ekstraksi cepat untuk banyak tautan sekaligus.'}
          </p>
        </div>

        {mode === 'link' ? (
          <div className="space-y-2">
            <div className="flex flex-col gap-2 sm:flex-row">
              <div className="relative min-w-0 flex-1">
                <Link2
                  aria-hidden
                  className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
                />
                <input
                  id="preset-url"
                  type="url"
                  inputMode="url"
                  autoComplete="off"
                  spellCheck={false}
                  aria-label="Tautan video TikTok / YouTube"
                  placeholder="Tempel link TikTok / YouTube di sini…"
                  value={url}
                  onChange={(event) => {
                    setUrl(event.target.value);
                    resetFeedback();
                  }}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' && canScan) void handleScan();
                  }}
                  className="h-11 w-full rounded-xl border border-emerald-400/20 bg-obsidian/50 pl-9 pr-24 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
                />
                {platform ? (
                  <span
                    className="num pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 whitespace-nowrap rounded-md border border-emerald-400/25 bg-obsidian/80 px-2 py-0.5 text-[11px] font-medium text-emerald-300"
                  >
                    {PLATFORM_LABEL[platform]}
                  </span>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-2">
                <Button
                  className="flex-1 sm:flex-none"
                  icon={<ClipboardPaste aria-hidden className="size-4" />}
                  onClick={() => void handlePaste()}
                >
                  Tempel
                </Button>
                <Button
                  variant="primary"
                  className="flex-1 sm:flex-none"
                  loading={busy}
                  disabled={!canScan}
                  icon={<Search aria-hidden className="size-4" />}
                  onClick={() => void handleScan()}
                >
                  Cari
                </Button>
              </div>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <label htmlFor="preset-text" className="text-sm font-medium text-ink">
                Tempel deskripsi, komentar, atau bio video
              </label>
              <span className="text-xs text-ink-faint">Duplikat & parameter pelacak dibersihkan otomatis</span>
            </div>
            <textarea
              id="preset-text"
              rows={7}
              value={text}
              onChange={(event) => setText(event.target.value)}
              placeholder="Contoh: Preset 9:16 5MB ambil di https://alight.link/... atau XML di drive.google.com/..."
              className="w-full resize-y rounded-xl border border-emerald-400/20 bg-obsidian/50 p-3 text-sm leading-relaxed text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
            />
            <div className="flex justify-end">
              <Button
                variant="primary"
                icon={<TextCursorInput aria-hidden className="size-4" />}
                onClick={handleExtractText}
              >
                Ekstrak Sekarang
              </Button>
            </div>
          </div>
        )}

        <p className="-mt-1 flex flex-wrap items-center gap-x-1 gap-y-1 text-xs text-ink-faint">
          <span className="whitespace-nowrap">Coba contoh:</span>
          {EXAMPLES.map((example, index) => (
            <Fragment key={example.id}>
              {index > 0 ? <span aria-hidden className="px-0.5 text-ink-faint/60">·</span> : null}
              <button
                type="button"
                disabled={busy}
                onClick={() => handleExample(example)}
                className="inline-flex min-h-9 shrink-0 items-center whitespace-nowrap rounded-md px-1 text-xs font-medium text-emerald-300 underline decoration-emerald-400/40 underline-offset-4 transition-colors hover:text-emerald-200 hover:decoration-emerald-300 disabled:opacity-50"
              >
                {example.label}
              </button>
            </Fragment>
          ))}
        </p>

        {busy ? (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-3 rounded-xl border border-emerald-400/15 bg-obsidian/40 px-4 py-3.5"
          >
            <span
              aria-hidden
              className="size-6 shrink-0 animate-spin rounded-full border-2 border-emerald-400/25 border-t-emerald-300"
            />
            <div className="min-w-0">
              <p className="num text-sm font-medium text-ink">Memindai... {(elapsedMs / 1000).toFixed(1)}s</p>
              <p className="mt-0.5 text-xs text-ink-muted">Mengecek deskripsi, bio & metadata publik</p>
            </div>
          </div>
        ) : null}

        {error ? <Alert tone="error">{error}</Alert> : null}
        {warning ? (
          <Alert
            tone="warn"
            action={
              mode === 'link' ? (
                <Button
                  size="sm"
                  icon={<TextCursorInput aria-hidden className="size-4" />}
                  onClick={() => {
                    setMode('text');
                    resetFeedback();
                  }}
                >
                  Tempel Deskripsi / Komentar Manual
                </Button>
              ) : undefined
            }
          >
            {warning}
          </Alert>
        ) : null}
      </Panel>

      {hasResults && !busy ? (
        <Panel className="space-y-5">
          <div className="flex flex-col gap-1.5 sm:flex-row sm:items-end sm:justify-between sm:gap-4">
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-ink">{results.length} preset ditemukan</h2>
              <p className="num mt-0.5 text-xs leading-relaxed text-ink-muted sm:text-sm">
                {stats
                  ? `${stats.unique} tautan unik · ${stats.duplicates} duplikat dibersihkan`
                  : 'Pilih preset untuk melihat detail dan aksi cepat.'}
              </p>
            </div>
            {scanTimeMs !== null ? (
              <span className="num shrink-0 text-xs text-ink-faint">durasi {(scanTimeMs / 1000).toFixed(1)}s</span>
            ) : null}
          </div>

          <div className="grid gap-6 lg:grid-cols-12">
            <div className="min-w-0 space-y-4 lg:col-span-7">
              <SourcePreview source={source} tookMs={scanTimeMs} count={results.length} />

              <ul className="space-y-2">
                {results.map((preset) => {
                  const meta = TYPE_META[preset.type];
                  const isSaved = savedUrls.has(preset.url);
                  const isSelected = selected?.url === preset.url;
                  const direct = isDirectPresetHost(preset.url);
                  const copyKey = `res-${preset.url}`;
                  return (
                    <li
                      key={preset.url}
                      className={`flex flex-col gap-3 rounded-xl border px-3.5 py-3 transition-colors sm:flex-row sm:items-center sm:gap-4 ${
                        isSelected
                          ? 'border-emerald-400/45 bg-emerald-500/[0.07]'
                          : 'border-emerald-400/10 bg-obsidian/25 hover:border-emerald-400/25'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectPreset(preset)}
                        aria-pressed={isSelected}
                        className="flex min-w-0 flex-1 items-start gap-3 rounded-lg text-left"
                      >
                        <span
                          aria-hidden
                          className="grid h-11 w-14 shrink-0 place-items-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 font-display text-sm font-bold tracking-tight text-emerald-300"
                        >
                          {meta.block}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block font-display text-[15px] font-semibold leading-snug text-ink">
                            {meta.title}
                          </span>
                          <span className="num mt-0.5 block text-xs text-ink-muted">
                            {meta.block} · {mode === 'text' ? 'Deskripsi' : preset.ratio}
                          </span>
                          <span className="mt-1 block break-all font-mono text-[12px] leading-relaxed text-emerald-200/85">
                            {preset.url}
                          </span>
                        </span>
                      </button>
                      <div className="flex flex-wrap gap-2 sm:shrink-0 sm:justify-end">
                        <Button
                          size="sm"
                          icon={
                            direct ? (
                              <ExternalLink aria-hidden className="size-3.5" />
                            ) : (
                              <Download aria-hidden className="size-3.5" />
                            )
                          }
                          onClick={() => openExternal(preset.url)}
                        >
                          {direct ? 'Buka' : 'Ambil file'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          icon={
                            copiedKey === copyKey ? (
                              <Check aria-hidden className="size-3.5 text-emerald-300" />
                            ) : (
                              <Copy aria-hidden className="size-3.5" />
                            )
                          }
                          onClick={() => void handleCopy(preset.url, copyKey)}
                        >
                          {copiedKey === copyKey ? 'Tersalin' : 'Salin'}
                        </Button>
                        <Button
                          size="sm"
                          variant="ghost"
                          className={isSaved ? 'text-emerald-300' : ''}
                          disabled={isSaved}
                          icon={
                            isSaved ? (
                              <BookmarkCheck aria-hidden className="size-3.5" />
                            ) : (
                              <BookmarkPlus aria-hidden className="size-3.5" />
                            )
                          }
                          onClick={() => handleSave(preset)}
                        >
                          {isSaved ? 'Tersimpan' : 'Simpan'}
                        </Button>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>

            <aside className="min-w-0 lg:col-span-5">
              {selected ? (
                <div className="space-y-4 rounded-xl border border-emerald-400/15 bg-obsidian/35 p-4 lg:sticky lg:top-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="font-display text-sm font-semibold text-ink">Detail & Aksi Cepat</h3>
                    <span className="num rounded-md border border-emerald-400/25 bg-emerald-500/10 px-2 py-0.5 text-[11px] text-emerald-300">
                      {TYPE_META[selected.type].block} · {selected.ratio}
                    </span>
                  </div>
                  <div className="min-w-0">
                    <p className="font-display text-base font-semibold leading-snug text-ink">
                      {TYPE_META[selected.type].title}
                    </p>
                    <p className="mt-0.5 text-xs leading-relaxed text-ink-muted">
                      {selectedSaved
                        ? 'Sudah ada di Katalog — ubah catatan di bawah lalu simpan untuk memperbarui.'
                        : 'Belum tersimpan di Katalog.'}
                    </p>
                  </div>
                  <div className="min-w-0">
                    <p className="mb-1 text-[11px] uppercase tracking-wide text-ink-faint">URL bersih</p>
                    <p className="select-all break-all rounded-lg border border-emerald-400/12 bg-obsidian/50 px-3 py-2 font-mono text-[12px] leading-relaxed text-emerald-200/90">
                      {selected.url}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="preset-note" className="mb-1.5 block text-xs font-medium text-ink">
                      Catatan / BPM <span className="font-normal text-ink-faint">(opsional)</span>
                    </label>
                    <input
                      id="preset-note"
                      type="text"
                      maxLength={280}
                      value={noteDraft}
                      onChange={(event) => setNoteDraft(event.target.value)}
                      placeholder="Contoh: 128 BPM · cocok untuk transisi"
                      className="h-11 w-full rounded-xl border border-emerald-400/20 bg-obsidian/50 px-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
                    />
                    <p className="mt-1.5 text-[11px] leading-relaxed text-ink-faint">
                      Angka seperti “128 BPM” otomatis terbaca sebagai tempo di Katalog.
                    </p>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="primary"
                      icon={
                        selectedSaved ? (
                          <Save aria-hidden className="size-4" />
                        ) : (
                          <BookmarkPlus aria-hidden className="size-4" />
                        )
                      }
                      onClick={() => handleSave(selected, noteDraft)}
                    >
                      {selectedSaved ? 'Perbarui di Katalog' : 'Simpan ke Katalog'}
                    </Button>
                    <Button
                      variant="secondary"
                      icon={<FileCode2 aria-hidden className="size-4" />}
                      onClick={() => handleDownloadXml(selected)}
                    >
                      Unduh Template .XML
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      icon={
                        copiedKey === 'detail-url' ? (
                          <Check aria-hidden className="size-3.5 text-emerald-300" />
                        ) : (
                          <Copy aria-hidden className="size-3.5" />
                        )
                      }
                      onClick={() => void handleCopy(selected.url, 'detail-url')}
                    >
                      {copiedKey === 'detail-url' ? 'Tersalin' : 'Salin URL'}
                    </Button>
                  </div>
                </div>
              ) : null}
            </aside>
          </div>
        </Panel>
      ) : !busy ? (
        <Panel className="space-y-5">
          {scanned ? (
            <EmptyState
              icon={<Sparkles aria-hidden className="size-5" />}
              title="Tidak ada preset yang cocok"
              description={
                mode === 'text'
                  ? 'Tidak ditemukan tautan Alight Motion, Drive, MediaFire, MEGA, berkas .xml, atau CapCut di teks tersebut. Pastikan tautan disalin lengkap dengan https://.'
                  : 'Tidak ditemukan tautan preset di halaman ini. Salin caption atau komentar video, lalu tempel di mode "Tempel Deskripsi / Komentar".'
              }
              action={
                mode === 'link' ? (
                  <Button
                    variant="primary"
                    icon={<TextCursorInput aria-hidden className="size-4" />}
                    onClick={() => {
                      setMode('text');
                      resetFeedback();
                    }}
                  >
                    Tempel Deskripsi / Komentar Manual
                  </Button>
                ) : undefined
              }
            />
          ) : (
            <div className={recent.length > 0 ? 'grid gap-8 lg:grid-cols-2' : ''}>
              {recent.length > 0 ? (
                <section aria-label="Baru dipindai" className="min-w-0">
                  <h2 className="flex items-center gap-2 pb-1 font-display text-base font-semibold text-ink">
                    <HistoryIcon aria-hidden className="size-4 text-emerald-300" />
                    Baru Dipindai
                  </h2>
                  <ul>
                    {recent.map((entry) => {
                      const link = entry.link ?? '';
                      const key = `recent-${entry.id}`;
                      return (
                        <li
                          key={entry.id}
                          className="flex flex-col gap-2 border-t border-emerald-400/10 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                        >
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{entry.title}</p>
                            <p className="num mt-0.5 truncate text-xs text-ink-faint">
                              {entry.summary} · {formatRelative(entry.at)}
                            </p>
                          </div>
                          <div className="flex shrink-0 gap-1.5">
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={<ExternalLink aria-hidden className="size-3.5" />}
                              onClick={() => openExternal(link)}
                            >
                              Buka
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              icon={
                                copiedKey === key ? (
                                  <Check aria-hidden className="size-3.5 text-emerald-300" />
                                ) : (
                                  <Copy aria-hidden className="size-3.5" />
                                )
                              }
                              onClick={() => void handleCopy(link, key)}
                            >
                              {copiedKey === key ? 'Tersalin' : 'Salin'}
                            </Button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </section>
              ) : null}

              <section aria-label="Preset populer" className="min-w-0">
                <div className="flex items-center justify-between gap-3 pb-1">
                  <h2 className="flex items-center gap-2 font-display text-base font-semibold text-ink">
                    <Flame aria-hidden className="size-4 text-emerald-300" />
                    Preset Populer Siap Pakai
                  </h2>
                  {onOpenCatalog ? (
                    <button
                      type="button"
                      onClick={() => onOpenCatalog()}
                      className="inline-flex min-h-9 shrink-0 items-center gap-1 whitespace-nowrap rounded-lg px-2 text-xs font-medium text-emerald-300 transition-colors hover:text-emerald-200"
                    >
                      Lihat Katalog
                      <ArrowRight aria-hidden className="size-3.5" />
                    </button>
                  ) : null}
                </div>
                <ul>
                  {popular.map((item) => {
                    const key = `pop-${item.id}`;
                    const meta = TYPE_META[item.type];
                    return (
                      <li
                        key={item.id}
                        className="flex flex-col gap-2 border-t border-emerald-400/10 py-3 sm:flex-row sm:items-center sm:justify-between sm:gap-4"
                      >
                        <div className="flex min-w-0 items-center gap-3">
                          <span
                            aria-hidden
                            className="grid h-10 w-12 shrink-0 place-items-center rounded-lg border border-emerald-400/20 bg-emerald-500/10 font-display text-xs font-bold text-emerald-300"
                          >
                            {meta.block}
                          </span>
                          <div className="min-w-0">
                            <p className="truncate text-sm font-medium text-ink">{item.title}</p>
                            <p className="num mt-0.5 truncate text-xs text-ink-faint">
                              {item.category} · {item.ratio} · {meta.block}
                            </p>
                          </div>
                        </div>
                        <div className="flex shrink-0 gap-1.5">
                          <Button
                            size="sm"
                            variant="ghost"
                            icon={
                              copiedKey === key ? (
                                <Check aria-hidden className="size-3.5 text-emerald-300" />
                              ) : (
                                <Copy aria-hidden className="size-3.5" />
                              )
                            }
                            onClick={() => void handleCopy(item.url, key)}
                          >
                            {copiedKey === key ? 'Tersalin' : 'Salin'}
                          </Button>
                          <Button
                            size="sm"
                            icon={<ArrowUpRight aria-hidden className="size-3.5" />}
                            onClick={() => onOpenCatalog?.(item.title)}
                          >
                            Detail
                          </Button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              </section>
            </div>
          )}
        </Panel>
      ) : null}
    </div>
  );
}

function SourcePreview({
  source,
  tookMs,
  count,
}: {
  source: SourceInfo | null;
  tookMs: number | null;
  count: number;
}) {
  const [coverFailed, setCoverFailed] = useState(false);
  useEffect(() => {
    setCoverFailed(false);
  }, [source?.coverUrl]);

  if (!source) return null;
  const platformLabel =
    source.kind === 'text'
      ? 'Tempel teks'
      : source.platform === 'tiktok'
        ? 'TikTok'
        : source.platform === 'youtube'
          ? 'YouTube'
          : 'Web';
  const initials = source.kind === 'text' ? 'TE' : platformLabel.slice(0, 2).toUpperCase();
  const showCover = Boolean(source.coverUrl) && !coverFailed;

  return (
    <div className="flex items-center gap-3.5 rounded-xl border border-emerald-400/12 bg-obsidian/35 p-3">
      {showCover ? (
        <img
          src={source.coverUrl}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setCoverFailed(true)}
          className="h-16 w-12 shrink-0 rounded-lg border border-emerald-400/15 object-cover"
        />
      ) : (
        <span
          aria-hidden
          className="grid h-16 w-12 shrink-0 place-items-center rounded-lg border border-emerald-400/15 bg-emerald-500/10 font-display text-sm font-bold text-emerald-300"
        >
          {initials}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className="truncate font-display text-sm font-semibold text-ink">{source.title || 'Sumber tanpa judul'}</p>
        <p className="mt-0.5 truncate text-xs text-ink-muted">
          {[source.author, platformLabel].filter(Boolean).join(' · ')}
        </p>
        <p className="num mt-1 text-[11px] text-ink-faint">
          {tookMs !== null ? `Memindai ${(tookMs / 1000).toFixed(1)}s` : 'Selesai'} · {count} preset
        </p>
      </div>
    </div>
  );
}
