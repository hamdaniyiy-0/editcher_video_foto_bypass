import { useEffect, useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, History as HistoryIcon, Search, Trash2 } from 'lucide-react';
import { BackupPanel } from '../components/BackupPanel';
import { ConfirmDialog } from '../components/ConfirmDialog';
import { useToast } from '../components/Toast';
import { Button, EmptyState, PageHeader } from '../components/ui';
import { toolMeta, type TabId } from '../components/nav';
import {
  HISTORY_EVENT,
  clearHistory,
  getHistory,
  removeHistory,
  setPendingLink,
  setPendingPresetUrl,
  type HistoryEntry,
  type ToolId,
} from '../lib/storage';
import { copyText, formatRelative } from '../lib/utils';

type FilterId = 'all' | 'preset' | 'photo' | 'bypass' | 'video' | 'audio';

const FILTERS: Array<{ id: FilterId; label: string; tools: ToolId[] | null }> = [
  { id: 'all', label: 'Semua', tools: null },
  { id: 'preset', label: 'Preset', tools: ['preset'] },
  { id: 'photo', label: 'Foto HD', tools: ['photo'] },
  { id: 'bypass', label: 'Bypass HD', tools: ['bypass'] },
  { id: 'video', label: 'No WM', tools: ['video'] },
  { id: 'audio', label: 'MP3', tools: ['audio'] },
];

export function HistoryPage({ onOpen }: { onOpen: (tab: TabId, audio?: boolean) => void }) {
  const { toast } = useToast();
  const [entries, setEntries] = useState<HistoryEntry[]>(() => getHistory());
  const [filter, setFilter] = useState<FilterId>('all');
  const [query, setQuery] = useState('');
  const [copiedId, setCopiedId] = useState('');
  const [confirmClear, setConfirmClear] = useState(false);

  useEffect(() => {
    const refresh = () => setEntries(getHistory());
    window.addEventListener(HISTORY_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => {
      window.removeEventListener(HISTORY_EVENT, refresh);
      window.removeEventListener('storage', refresh);
    };
  }, []);

  const filtered = useMemo(() => {
    const active = FILTERS.find((item) => item.id === filter) ?? FILTERS[0];
    const needle = query.trim().toLowerCase();
    return entries.filter((entry) => {
      if (active.tools && !active.tools.includes(entry.tool)) return false;
      if (!needle) return true;
      return (
        entry.title.toLowerCase().includes(needle) ||
        entry.summary.toLowerCase().includes(needle) ||
        (entry.link ?? '').toLowerCase().includes(needle) ||
        toolMeta(entry.tool).label.toLowerCase().includes(needle)
      );
    });
  }, [entries, filter, query]);

  const handleCopy = async (entry: HistoryEntry) => {
    if (!entry.link) return;
    const ok = await copyText(entry.link);
    if (ok) {
      setCopiedId(entry.id);
      window.setTimeout(() => setCopiedId((current) => (current === entry.id ? '' : current)), 1800);
      toast('Tautan disalin');
    } else {
      toast('Tautan gagal disalin otomatis. Salin secara manual dari baris riwayat.', 'error');
    }
  };

  const handleReopen = (entry: HistoryEntry) => {
    if (entry.link && (entry.tool === 'video' || entry.tool === 'audio')) setPendingLink(entry.link);
    if (entry.link && entry.tool === 'preset') setPendingPresetUrl(entry.link);
    const meta = toolMeta(entry.tool);
    onOpen(meta.tab, meta.audio ?? false);
  };

  const handleRemove = (entry: HistoryEntry) => {
    removeHistory(entry.id);
    setEntries(getHistory());
    toast('Item riwayat dihapus', 'info');
  };

  const handleClear = () => {
    if (entries.length === 0) return;
    clearHistory();
    setEntries([]);
    setFilter('all');
    setQuery('');
    setConfirmClear(false);
    toast('Semua riwayat telah dibersihkan', 'info');
  };

  return (
    <div className="ec-enter space-y-6">
      <PageHeader
        title="Riwayat"
        description="Pemindaian preset, olah foto, render video, unduhan, dan ekstraksi audio tercatat di perangkat ini."
        actions={
          <Button
            variant="danger"
            icon={<Trash2 aria-hidden className="size-4" />}
            disabled={entries.length === 0}
            onClick={() => setConfirmClear(true)}
          >
            Bersihkan Riwayat
          </Button>
        }
      />

      <BackupPanel />

      <section className="min-w-0 space-y-4 border-t border-emerald-400/10 pt-6">
        <div className="relative">
          <label htmlFor="history-search" className="sr-only">
            Cari riwayat aktivitas
          </label>
          <Search
            aria-hidden
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-ink-faint"
          />
          <input
            id="history-search"
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Cari judul, tautan, atau metrik…"
            className="h-11 w-full rounded-xl border border-emerald-400/15 bg-obsidian/50 pl-9 pr-3 text-sm text-ink outline-none transition-colors placeholder:text-ink-faint focus:border-emerald-400/60"
          />
        </div>

        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filter jenis alat">
          {FILTERS.map((item) => {
            const active = filter === item.id;
            const count = item.tools ? entries.filter((entry) => item.tools?.includes(entry.tool)).length : entries.length;
            return (
              <button
                key={item.id}
                type="button"
                aria-pressed={active}
                onClick={() => setFilter(item.id)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-sm transition-colors ${
                  active
                    ? 'border-emerald-400/55 bg-emerald-500/15 font-medium text-ink'
                    : 'border-emerald-400/12 bg-slate-800/50 text-ink-muted hover:border-emerald-400/30 hover:text-ink'
                }`}
              >
                {item.label}
                <span className="num text-[11px] text-ink-faint">{count}</span>
              </button>
            );
          })}
        </div>

        <p className="num text-sm text-ink-muted">
          {filtered.length} dari {entries.length} aktivitas
        </p>
      </section>

      <section className="min-w-0 border-t border-emerald-400/10 pt-2">
        {entries.length === 0 ? (
          <EmptyState
            icon={<HistoryIcon className="size-5" />}
            title="Riwayat masih kosong"
            description="Gunakan salah satu tab di atas — aktivitas pertama kamu akan muncul di sini beserta tautan dan metriknya."
          />
        ) : filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="size-5" />}
            title="Tidak ada aktivitas yang cocok"
            description="Ubah kata kunci pencarian atau pilih filter alat lain. Pilih Semua untuk melihat seluruh riwayat."
          />
        ) : (
          <div className="ec-no-scrollbar -mx-4 overflow-x-auto px-4 sm:-mx-6 sm:px-6 lg:mx-0 lg:px-0">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <thead>
                <tr className="border-b border-emerald-400/10 text-[11px] uppercase tracking-wide text-ink-faint">
                  <th scope="col" className="px-3 py-3 font-medium first:pl-0">
                    Alat
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Judul / Berkas
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Metrik
                  </th>
                  <th scope="col" className="px-3 py-3 font-medium">
                    Waktu
                  </th>
                  <th scope="col" className="px-3 py-3 text-right font-medium last:pr-0">
                    Aksi
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-emerald-400/10">
                {filtered.map((entry) => {
                  const meta = toolMeta(entry.tool);
                  const Icon = meta.icon;
                  const canReopen = entry.tool !== 'history';
                  return (
                    <tr key={entry.id} className="align-top">
                      <td className="px-3 py-3.5 first:pl-0">
                        <span className="flex items-center gap-2 whitespace-nowrap text-ink">
                          <Icon aria-hidden className="size-4 shrink-0 text-emerald-300" />
                          {meta.label}
                        </span>
                      </td>
                      <td className="max-w-[240px] px-3 py-3.5">
                        <span className="flex items-center gap-3">
                          {entry.thumb ? (
                            <img
                              src={entry.thumb}
                              alt=""
                              className="size-10 shrink-0 rounded-md border border-emerald-400/15 object-cover"
                            />
                          ) : null}
                          <span className="break-words text-ink">{entry.title}</span>
                        </span>
                        {entry.link ? (
                          <span className="mt-1 block break-all font-mono text-[11px] leading-relaxed text-ink-faint">
                            {entry.link}
                          </span>
                        ) : null}
                      </td>
                      <td className="num px-3 py-3.5 text-xs leading-relaxed text-ink-muted">{entry.summary}</td>
                      <td className="whitespace-nowrap px-3 py-3.5 text-xs text-ink-muted">
                        <span title={new Date(entry.at).toLocaleString('id-ID')}>{formatRelative(entry.at)}</span>
                      </td>
                      <td className="px-3 py-3.5 last:pr-0">
                        <div className="flex flex-wrap justify-end gap-1.5">
                          {entry.link ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Salin ulang tautan ${entry.title}`}
                              icon={
                                copiedId === entry.id ? (
                                  <Check className="size-3.5 text-emerald-300" />
                                ) : (
                                  <Copy className="size-3.5" />
                                )
                              }
                              onClick={() => void handleCopy(entry)}
                            >
                              {copiedId === entry.id ? 'Tersalin' : 'Salin'}
                            </Button>
                          ) : null}
                          {canReopen ? (
                            <Button
                              size="sm"
                              variant="ghost"
                              aria-label={`Buka ulang ${meta.label}`}
                              icon={<ExternalLink className="size-3.5" />}
                              onClick={() => handleReopen(entry)}
                            >
                              Buka Ulang
                            </Button>
                          ) : null}
                          <Button
                            size="sm"
                            variant="ghost"
                            className="text-danger hover:bg-danger/10 hover:text-danger"
                            aria-label={`Hapus riwayat ${entry.title}`}
                            icon={<Trash2 className="size-3.5" />}
                            onClick={() => handleRemove(entry)}
                          >
                            Hapus
                          </Button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmClear}
        title="Bersihkan semua riwayat?"
        onCancel={() => setConfirmClear(false)}
        actions={
          <>
            <Button onClick={() => setConfirmClear(false)}>Batal</Button>
            <Button variant="danger" icon={<Trash2 aria-hidden className="size-4" />} onClick={handleClear}>
              Ya, Bersihkan
            </Button>
          </>
        }
      >
        <p>
          <span className="num font-medium text-ink">{entries.length} aktivitas</span> akan dihapus dari perangkat ini.
          Preset yang tersimpan di Katalog tidak ikut terhapus. Tindakan ini tidak dapat dibatalkan.
        </p>
      </ConfirmDialog>
    </div>
  );
}
