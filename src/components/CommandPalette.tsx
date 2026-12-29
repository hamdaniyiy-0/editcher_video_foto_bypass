import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { CornerDownLeft, History as HistoryIcon, LayoutGrid, Search, type LucideIcon } from 'lucide-react';
import { TABS, toolMeta, type TabId } from './nav';
import { Kbd } from './ui';
import { CURATED_PRESETS, type CuratedPreset } from '../lib/catalog';
import {
  SAVED_EVENT,
  getHistory,
  getSavedPresets,
  type HistoryEntry,
} from '../lib/storage';
import type { SavedPreset } from '../lib/presetXml';

interface CommandItem {
  key: string;
  group: 'Navigasi' | 'Katalog Preset' | 'Riwayat';
  label: string;
  sub: string;
  icon: LucideIcon;
  run: () => void;
}

const GROUP_ORDER: CommandItem['group'][] = ['Navigasi', 'Katalog Preset', 'Riwayat'];

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenCatalog,
  onReopenHistory,
}: {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: TabId) => void;
  onOpenCatalog: (query?: string) => void;
  onReopenHistory: (entry: HistoryEntry) => void;
}) {
  const [query, setQuery] = useState('');
  const [active, setActive] = useState(0);
  const [saved, setSaved] = useState<SavedPreset[]>([]);
  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const refresh = () => setSaved(getSavedPresets());
    refresh();
    setHistory(getHistory().slice(0, 8));
    setQuery('');
    setActive(0);
    window.addEventListener(SAVED_EVENT, refresh);
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener(SAVED_EVENT, refresh);
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
    };
  }, [open, onClose]);

  const allItems = useMemo<CommandItem[]>(() => {
    const nav: CommandItem[] = TABS.map((tab) => ({
      key: `nav-${tab.id}`,
      group: 'Navigasi',
      label: tab.label,
      sub: tab.description,
      icon: tab.icon,
      run: () => onNavigate(tab.id),
    }));

    const savedItems: CommandItem[] = saved.map((item) => ({
      key: `cat-${item.id}`,
      group: 'Katalog Preset',
      label: item.title,
      sub: `Tersimpan · ${item.type} · ${item.ratio}${item.bpm ? ` · ${item.bpm} BPM` : ''}`,
      icon: LayoutGrid,
      run: () => onOpenCatalog(item.title),
    }));
    const savedTitles = new Set(saved.map((item) => item.title.toLowerCase()));
    const curatedItems: CommandItem[] = CURATED_PRESETS.filter(
      (item: CuratedPreset) => !savedTitles.has(item.title.toLowerCase()),
    ).map((item) => ({
      key: `cat-${item.id}`,
      group: 'Katalog Preset',
      label: item.title,
      sub: `${item.category} · ${item.type} · ${item.ratio}`,
      icon: LayoutGrid,
      run: () => onOpenCatalog(item.title),
    }));

    const historyItems: CommandItem[] = history.map((entry) => {
      const meta = toolMeta(entry.tool);
      return {
        key: `hist-${entry.id}`,
        group: 'Riwayat',
        label: entry.title,
        sub: `${meta.label} · ${entry.summary}`,
        icon: entry.tool === 'history' ? HistoryIcon : meta.icon,
        run: () => onReopenHistory(entry),
      };
    });

    return [...nav, ...savedItems, ...curatedItems, ...historyItems];
  }, [saved, history, onNavigate, onOpenCatalog, onReopenHistory]);

  const grouped = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const filtered = needle
      ? allItems.filter((item) =>
          `${item.label} ${item.sub} ${item.group}`.toLowerCase().includes(needle),
        )
      : allItems;
    const limits: Record<CommandItem['group'], number> = {
      Navigasi: 6,
      'Katalog Preset': 8,
      Riwayat: 6,
    };
    return GROUP_ORDER.map((group) => ({
      group,
      items: filtered.filter((item) => item.group === group).slice(0, limits[group]),
    })).filter((section) => section.items.length > 0);
  }, [allItems, query]);

  const flat = useMemo(() => grouped.flatMap((section) => section.items), [grouped]);
  const safeActive = flat.length > 0 ? Math.min(active, flat.length - 1) : 0;

  useEffect(() => {
    setActive(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const node = listRef.current?.querySelector<HTMLElement>(`[data-index="${safeActive}"]`);
    node?.scrollIntoView({ block: 'nearest' });
  }, [safeActive, open, grouped]);

  if (!open) return null;

  const runItem = (item: CommandItem | undefined) => {
    if (!item) return;
    onClose();
    item.run();
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (flat.length > 0) setActive((safeActive + 1) % flat.length);
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (flat.length > 0) setActive((safeActive - 1 + flat.length) % flat.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      runItem(flat[safeActive]);
    }
  };

  let runningIndex = -1;

  return createPortal(
    <div
      className="fixed inset-0 z-[65] flex items-start justify-center bg-obsidian/75 px-3 pt-[10vh] backdrop-blur-sm sm:px-4 sm:pt-[12vh]"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cari Cepat"
        className="ec-pop flex max-h-[76vh] w-full max-w-xl flex-col overflow-hidden rounded-2xl border border-emerald-400/30 bg-slate-850 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.95)]"
      >
        <div className="flex items-center gap-2.5 border-b border-emerald-400/10 px-4">
          <Search aria-hidden className="size-4 shrink-0 text-emerald-300" />
          <input
            autoFocus
            type="text"
            role="combobox"
            aria-label="Cari tab, preset, atau riwayat"
            aria-expanded="true"
            aria-controls="ec-palette-list"
            aria-autocomplete="list"
            aria-activedescendant={flat.length > 0 ? `ec-palette-opt-${safeActive}` : undefined}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Cari tab, preset, atau riwayat…"
            className="min-h-12 w-full min-w-0 flex-1 bg-transparent py-3.5 text-[15px] text-ink outline-none placeholder:text-ink-faint"
          />
          <Kbd>Esc</Kbd>
        </div>

        <div ref={listRef} id="ec-palette-list" role="listbox" aria-label="Hasil pencarian cepat" className="min-h-0 flex-1 overflow-y-auto p-2">
          {flat.length === 0 ? (
            <div className="px-3 py-8 text-center">
              <p className="text-sm font-medium text-ink">Tidak ada hasil untuk “{query.trim()}”</p>
              <p className="mt-1 text-xs leading-relaxed text-ink-faint">
                Coba kata kunci lain, atau cari langsung di tab Katalog Preset.
              </p>
            </div>
          ) : (
            grouped.map((section) => (
              <div key={section.group} className="mb-1 last:mb-0">
                <p className="px-2.5 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-ink-faint">
                  {section.group}
                </p>
                <ul>
                  {section.items.map((item) => {
                    runningIndex += 1;
                    const index = runningIndex;
                    const Icon = item.icon;
                    const isActive = index === safeActive;
                    return (
                      <li key={item.key} role="presentation">
                        <button
                          type="button"
                          id={`ec-palette-opt-${index}`}
                          data-index={index}
                          role="option"
                          aria-selected={isActive}
                          onMouseMove={() => {
                            if (!isActive) setActive(index);
                          }}
                          onClick={() => runItem(item)}
                          className={`flex min-h-11 w-full items-center gap-3 rounded-lg px-2.5 py-2 text-left transition-colors ${
                            isActive ? 'bg-emerald-500/15 text-ink' : 'text-ink-muted hover:bg-white/[0.03]'
                          }`}
                        >
                          <span
                            aria-hidden
                            className={`grid size-8 shrink-0 place-items-center rounded-lg border ${
                              isActive
                                ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
                                : 'border-emerald-400/12 bg-obsidian/40 text-emerald-300/80'
                            }`}
                          >
                            <Icon className="size-4" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <span className="block truncate text-sm font-medium">{item.label}</span>
                            <span className="block truncate text-xs text-ink-faint">{item.sub}</span>
                          </span>
                          {isActive ? (
                            <CornerDownLeft aria-hidden className="size-3.5 shrink-0 text-emerald-300" />
                          ) : null}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              </div>
            ))
          )}
        </div>

        <div className="hidden items-center gap-x-4 gap-y-1 border-t border-emerald-400/10 px-4 py-2.5 text-[11px] text-ink-faint sm:flex">
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Kbd>↑</Kbd>
            <Kbd>↓</Kbd> pilih
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Kbd>Enter</Kbd> buka
          </span>
          <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
            <Kbd>Esc</Kbd> tutup
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
