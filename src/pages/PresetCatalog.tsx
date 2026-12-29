import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, Copy, Download, LayoutGrid, Search, Trash2 } from 'lucide-react';
import { BackupPanel } from '../components/BackupPanel';
import { useToast } from '../components/Toast';
import { Button, EmptyState, Modal, PageHeader, Segmented } from '../components/ui';
import { CATEGORIES, CURATED_PRESETS } from '../lib/catalog';
import { makeAmXml } from '../lib/presetXml';
import {
  CATALOG_SEARCH_EVENT,
  HISTORY_EVENT,
  SAVED_EVENT,
  getSavedPresets,
  removeSavedPreset,
  takePendingCatalogSearch,
  updateSavedPreset,
} from '../lib/storage';
import type { PresetRatio, PresetType } from '../lib/presetParser';
import { copyText, downloadBlob, formatRelative, sanitizeFilename } from '../lib/utils';

type FormatFilter = 'Semua' | '5MB' | 'XML' | 'Drive';
type ViewFilter = 'all' | 'saved';
type SortMode = 'new' | 'az' | 'bpm';

interface CatalogItem {
  id: string;
  title: string;
  author: string;
  category: string;
  type: PresetType;
  ratio: PresetRatio;
  url: string;
  note: string;
  bpm?: number;
  saved: boolean;
  savedAt: number;
  order: number;
}

const TYPE_BLOCK: Record<PresetType, string> = {
  '5MB': '5MB',
  XML: 'XML',
  Drive: 'DRV',
  CapCut: 'CAP',
};

const SORT_LABEL: Record<SortMode, string> = {
  new: 'Terbaru',
  az: 'A–Z',
  bpm: 'BPM',
};

export function PresetCatalogPage({ onOpenPreset }: { onOpenPreset?: () => void }) {
  const { toast } = useToast();
  const [saved, setSaved] = useState(() => getSavedPresets());
  const [view, setView] = useState<ViewFilter>('all');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('Semua');
  const [format, setFormat] = useState<FormatFilter>('Semua');
  const [sort, setSort] = useState<SortMode>('new');
  const [copiedId, setCopiedId] = useState('');
  const [drafts, setDrafts] = useState<Record<string, { bpm?: string; note?: string }>>({});
  const [deleteTarget, setDeleteTarget] = useState<CatalogItem | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const refresh = () => {
      const next = getSavedPresets();
      setSaved(next);
      // Keep in-progress inline drafts (our own auto-save re-emits SAVED_EVENT); only drop drafts
      // for presets that no longer exist (e.g. after a restore or delete).
      const ids = new Set(next.map((item) => item.id));
      setDrafts((prev) => {
        const keys = Object.keys(prev);
        if (keys.every((key) => ids.has(key))) return prev;
        const out = { ...prev };
        for (const key of keys) {
          if (!ids.has(key)) delete out[key];
        }
        return out;
      });
    };
    window.addEventListener(SAVED_EVENT, refresh);
    window.addEventListener(HISTORY_EVENT, refresh);
    return () => {
      window.removeEventListener(SAVED_EVENT, refresh);
      window.removeEventListener(HISTORY_EVENT, refresh);
    };
  }, []);

  /* "Lihat Katalog" / Cari Cepat pass a search query into this tab. */
  useEffect(() => {
    const apply = (event?: Event) => {
      const detail = (event as CustomEvent<string> | undefined)?.detail;
      const next = (detail || takePendingCatalogSearch()).trim();
      if (!next) return;
      setView('all');
      setCategory('Semua');
      setQuery(next);
    };
    apply();
    window.addEventListener(CATALOG_SEARCH_EVENT, apply as EventListener);
    return () => window.removeEventListener(CATALOG_SEARCH_EVENT, apply as EventListener);
  }, []);

  const items = useMemo<CatalogItem[]>(() => {
    let order = 0;
    const savedItems: CatalogItem[] = saved.map((item) => ({
      id: item.id,
      title: item.title,
      author: item.author,
      category: 'Simpanan',
      type: item.type,
      ratio: item.ratio,
      url: item.url,
      note: item.note ?? '',
      bpm: item.bpm,
      saved: true,
      savedAt: item.savedAt,
      order: order++,
    }));
    const curatedItems: CatalogItem[] = CURATED_PRESETS.map((item) => ({
      id: item.id,
      title: item.title,
      author: item.author,
      category: item.category,
      type: item.type,
      ratio: item.ratio,
      url: item.url,
      note: item.note,
      saved: false,
      savedAt: 0,
      order: order++,
    }));
    return [...savedItems, ...curatedItems];
  }, [saved]);

  const scoped = useMemo(() => (view === 'saved' ? items.filter((item) => item.saved) : items), [items, view]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const list = scoped.filter((item) => {
      if (view === 'all' && category !== 'Semua' && item.category !== category) return false;
      if (format !== 'Semua' && item.type !== format) return false;
      if (!needle) return true;
      return (
        item.title.toLowerCase().includes(needle) ||
        item.author.toLowerCase().includes(needle) ||
        item.note.toLowerCase().includes(needle) ||
        item.category.toLowerCase().includes(needle) ||
        (item.bpm ? `${item.bpm} bpm` : '').includes(needle)
      );
    });
    const sorted = [...list];
    if (sort === 'az') {
      sorted.sort((a, b) => a.title.localeCompare(b.title, 'id', { sensitivity: 'base' }));
    } else if (sort === 'bpm') {
      sorted.sort((a, b) => {
        if (a.bpm && b.bpm) return b.bpm - a.bpm || a.title.localeCompare(b.title, 'id');
        if (a.bpm) return -1;
        if (b.bpm) return 1;
        return a.order - b.order;
      });
    } else {
      sorted.sort((a, b) => b.savedAt - a.savedAt || a.order - b.order);
    }
    return sorted;
  }, [scoped, view, category, format, query, sort]);

  const handleCopy = async (item: CatalogItem) => {
    const ok = await copyText(item.url);
    if (ok) {
      setCopiedId(item.id);
      window.setTimeout(() => setCopiedId((current) => (current === item.id ? '' : current)), 1800);
      toast('Tautan disalin');
    } else {
      toast('Tautan gagal disalin otomatis. Salin secara manual dari kartu preset.', 'error');
    }
  };

  const handleDownloadXml = (item: CatalogItem) => {
    try {
      const xml = makeAmXml({
        id: item.id,
        title: item.title,
        author: item.author,
        category: item.saved ? 'Jedag-Jedug' : item.category,
        type: item.type,
        ratio: item.ratio,
        url: item.url,
        bpm: item.bpm,
        note: item.note || undefined,
      });
      const blob = new Blob([xml], { type: 'application/xml;charset=utf-8' });
      downloadBlob(blob, `${sanitizeFilename(item.title, 'preset')}.xml`);
      toast('Template XML diunduh');
    } catch {
      toast('Template XML gagal dibuat. Coba lagi.', 'error');
    }
  };

  const confirmDelete = () => {
    if (!deleteTarget) return;
    removeSavedPreset(deleteTarget.id);
    setDeleteTarget(null);
    toast(`"${deleteTarget.title}" dihapus dari Katalog`, 'info');
  };

  const editNote = (item: CatalogItem, raw: string) => {
    const value = raw.slice(0, 280);
    setDrafts((prev) => ({ ...prev, [item.id]: { ...prev[item.id], note: value } }));
    updateSavedPreset(item.id, { note: value.trim() || undefined });
  };

  const editBpm = (item: CatalogItem, raw: string) => {
    const digits = raw.replace(/[^\d]/g, '').slice(0, 3);
    setDrafts((prev) => ({ ...prev, [item.id]: { ...prev[item.id], bpm: digits } }));
    const num = Number(digits);
    const valid = digits !== '' && Number.isFinite(num) && num >= 30 && num <= 400;
    updateSavedPreset(item.id, { bpm: valid ? Math.round(num) : undefined });
  };

  const commitDraft = (id: string, field: 'bpm' | 'note') => {
    setDrafts((prev) => {
      const current = prev[id];
      if (!current) return prev;
      const next = { ...current };
      delete next[field];
      const rest = { ...prev, [id]: next };
      if (next.bpm === undefined && next.note === undefined) delete rest[id];
      return rest;
    });
    setSaved(getSavedPresets());
  };

  const categoryOptions = ['Semua', ...CATEGORIES, 'Simpanan'];

  return (
    <div className="ec-enter space-y-6">
      <PageHeader
        title="Katalog Preset"
        description="Preset kurasi siap pakai dan tautan yang kamu simpan dari tab Preset. Unduh sebagai template .XML atau atur BPM & catatan."
      />

      <BackupPanel compact />

      <section className="min-w-0 space-y-4 border-t border-emerald-400/10 pt-6">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <Segmented<ViewFilter>
            label="Sumber katalog"
            value={view}
            onChange={(next) => {
              setView(next);
              setCategory('Semua');
            }}
            options={[
              { value: 'all', label: 'Semua Katalog', hint: String(items.length) },
              { value: 'saved', label: 'Tersimpan', hint: String(saved.length) },
            ]}
          />
          <Segmented<SortMode>
            label="Urutkan katalog"
            value={sort}
            onChange={setSort}
            options={(Object.keys(SORT_LABEL) as SortMode[]).map((value) => ({ value, label: SORT_LABEL[value] }))}
          />
        </div>

        <div className="flex flex-col gap-3 lg:flex-row lg:items-center">
          <div className="relative min-w-0 flex-1">
            <label htmlFor="catalog-search" className="sr-only">
              Cari judul, kreator, atau kategori preset
            </label>
            <Search
              aria-hidden
              className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
            />
            <input
              ref={searchRef}
              id="catalog-search"
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Cari judul, kreator, kategori, atau BPM…"
              className="h-11 w-full rounded-xl border border-emerald-400/15 bg-obsidian/50 pl-9 pr-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
            />
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <span className="text-sm text-ink-muted">Format</span>
            <Segmented<FormatFilter>
              label="Filter format preset"
              value={format}
              onChange={setFormat}
              options={[
                { value: 'Semua', label: 'Semua' },
                { value: '5MB', label: '5MB' },
                { value: 'XML', label: 'XML' },
                { value: 'Drive', label: 'Drive' },
              ]}
            />
          </div>
        </div>

        {view === 'all' ? (
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter kategori preset">
            {categoryOptions.map((option) => {
              const active = category === option;
              return (
                <button
                  key={option}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setCategory(option)}
                  className={`min-h-11 shrink-0 whitespace-nowrap rounded-xl border px-3.5 text-sm transition-colors ${
                    active
                      ? 'border-emerald-400/55 bg-emerald-500/15 font-medium text-ink'
                      : 'border-emerald-400/12 bg-slate-800/50 text-ink-muted hover:border-emerald-400/30 hover:text-ink'
                  }`}
                >
                  {option}
                </button>
              );
            })}
          </div>
        ) : null}

        <p className="num text-sm text-ink-muted">
          {filtered.length} dari {scoped.length} preset
          {sort === 'bpm' ? <span className="text-ink-faint"> · preset tanpa BPM tampil di bawah</span> : null}
        </p>
      </section>

      {scoped.length === 0 && view === 'saved' ? (
        <EmptyState
          icon={<LayoutGrid className="size-5" />}
          title="Belum ada preset tersimpan"
          description="Buka tab Preset, pindai tautan atau tempel deskripsi video, lalu tekan Simpan pada hasil untuk mengumpulkannya di sini."
          action={
            onOpenPreset ? (
              <Button variant="primary" icon={<Search className="size-4" />} onClick={onOpenPreset}>
                Buka tab Preset
              </Button>
            ) : undefined
          }
        />
      ) : filtered.length === 0 ? (
        <EmptyState
          icon={<Search className="size-5" />}
          title="Tidak ada preset yang cocok"
          description="Ubah kata kunci, kategori, atau format. Kamu juga bisa menyimpan tautan baru dari tab Preset."
        />
      ) : (
        <ul className="grid gap-x-4 gap-y-0 md:grid-cols-2 xl:grid-cols-3">
          {filtered.map((item) => {
            const draft = drafts[item.id];
            const noteValue = draft?.note ?? item.note;
            const bpmValue = draft?.bpm ?? (item.bpm ? String(item.bpm) : '');
            const invalidBpm = bpmValue !== '' && (Number(bpmValue) < 30 || Number(bpmValue) > 400);
            const savedLabel = item.saved
              ? `Disimpan ${formatRelative(item.savedAt)}`
              : item.category;
            return (
              <li
                key={item.id}
                className="flex min-w-0 flex-col gap-3 border-t border-emerald-400/10 py-5 first:border-t-0 md:[&:nth-child(2)]:border-t-0 md:[&:nth-child(2)]:pt-0 xl:[&:nth-child(3)]:border-t-0 xl:[&:nth-child(3)]:pt-0"
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="font-display text-base font-semibold leading-snug text-ink">{item.title}</h2>
                    <p className="mt-0.5 truncate text-sm text-ink-muted">{item.author}</p>
                  </div>
                  <span className="num grid h-10 w-12 shrink-0 place-items-center rounded-lg border border-emerald-400/25 bg-emerald-500/10 font-display text-xs font-bold tracking-tight text-emerald-300">
                    {TYPE_BLOCK[item.type]}
                  </span>
                </div>

                <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-faint">
                  <span
                    className={`rounded-md border px-1.5 py-0.5 ${
                      item.saved
                        ? 'border-emerald-400/35 bg-emerald-500/10 text-emerald-200'
                        : 'border-emerald-400/15 bg-obsidian/40 text-ink-muted'
                    }`}
                  >
                    {savedLabel}
                  </span>
                  <span aria-hidden>·</span>
                  <span className="num">Rasio {item.ratio}</span>
                  {item.bpm ? (
                    <>
                      <span aria-hidden>·</span>
                      <span className="num rounded-md border border-cyan-400/25 bg-cyan-500/10 px-1.5 py-0.5 text-cyan-200">
                        {item.bpm} BPM
                      </span>
                    </>
                  ) : null}
                </p>

                {item.saved ? (
                  <div className="grid gap-2 sm:grid-cols-[92px_minmax(0,1fr)]">
                    <div>
                      <label htmlFor={`bpm-${item.id}`} className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                        BPM
                      </label>
                      <input
                        id={`bpm-${item.id}`}
                        type="text"
                        inputMode="numeric"
                        autoComplete="off"
                        value={bpmValue}
                        onChange={(event) => editBpm(item, event.target.value)}
                        onBlur={() => commitDraft(item.id, 'bpm')}
                        aria-invalid={invalidBpm}
                        aria-label={`BPM untuk ${item.title}`}
                        placeholder="128"
                        className={`num h-10 w-full rounded-lg border bg-obsidian/50 px-2.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60 ${
                          invalidBpm ? 'border-danger/60' : 'border-emerald-400/15'
                        }`}
                      />
                    </div>
                    <div className="min-w-0">
                      <label htmlFor={`note-${item.id}`} className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-ink-faint">
                        Catatan
                      </label>
                      <input
                        id={`note-${item.id}`}
                        type="text"
                        maxLength={280}
                        value={noteValue}
                        onChange={(event) => editNote(item, event.target.value)}
                        onBlur={() => commitDraft(item.id, 'note')}
                        aria-label={`Catatan untuk ${item.title}`}
                        placeholder="Contoh: cocok untuk transisi"
                        className="h-10 w-full rounded-lg border border-emerald-400/15 bg-obsidian/50 px-2.5 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
                      />
                    </div>
                    {invalidBpm ? (
                      <p className="text-[11px] text-warn sm:col-span-2">BPM harus 30–400. Nilai di luar rentang tidak disimpan.</p>
                    ) : null}
                  </div>
                ) : (
                  <p className="text-sm leading-relaxed text-ink-muted">{item.note}</p>
                )}

                <p className="break-all font-mono text-[11px] leading-relaxed text-emerald-200/70">{item.url}</p>

                <div className="mt-auto flex flex-wrap gap-2 pt-1">
                  <Button
                    size="sm"
                    icon={
                      copiedId === item.id ? (
                        <Check className="size-3.5 text-emerald-300" />
                      ) : (
                        <Copy className="size-3.5" />
                      )
                    }
                    onClick={() => void handleCopy(item)}
                  >
                    {copiedId === item.id ? 'Tersalin' : 'Salin Link'}
                  </Button>
                  <Button
                    size="sm"
                    variant="primary"
                    icon={<Download className="size-3.5" />}
                    onClick={() => handleDownloadXml(item)}
                  >
                    Unduh .XML
                  </Button>
                  {item.saved ? (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="text-danger hover:bg-danger/10 hover:text-danger"
                      icon={<Trash2 className="size-3.5" />}
                      onClick={() => setDeleteTarget(item)}
                      aria-label={`Hapus preset ${item.title}`}
                    >
                      Hapus
                    </Button>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <Modal open={Boolean(deleteTarget)} onClose={() => setDeleteTarget(null)} labelledBy="catalog-delete-title" className="max-w-md">
        <h2 id="catalog-delete-title" className="pr-10 font-display text-lg font-semibold text-ink">
          Hapus preset dari Katalog?
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-ink-muted">
          “{deleteTarget?.title}” beserta BPM dan catatannya akan dihapus dari perangkat ini. Kamu bisa mencadangkannya lewat Backup &amp; Restore sebelumnya.
        </p>
        <div className="mt-5 flex flex-wrap justify-end gap-2">
          <Button onClick={() => setDeleteTarget(null)}>Batal</Button>
          <Button variant="danger" icon={<Trash2 aria-hidden className="size-4" />} onClick={confirmDelete}>
            Hapus Preset
          </Button>
        </div>
      </Modal>
    </div>
  );
}
