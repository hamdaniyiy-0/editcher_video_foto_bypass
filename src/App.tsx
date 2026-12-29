import { useCallback, useEffect, useRef, useState } from 'react';
import { CommandPalette } from './components/CommandPalette';
import { TabBar } from './components/TabBar';
import { ToastProvider, useToast } from './components/Toast';
import { TopBar } from './components/TopBar';
import { DEFAULT_TAB, isTabId, tabMeta, toolMeta, type TabId } from './components/nav';
import { findVideoLink } from './lib/platform';
import {
  CATALOG_SEARCH_EVENT,
  HISTORY_EVENT,
  PRESET_PASTE_EVENT,
  SAVED_EVENT,
  getHistory,
  setPendingCatalogSearch,
  setPendingLink,
  setPendingPresetUrl,
} from './lib/storage';
import type { HistoryEntry } from './lib/storage';
import { BypassHdPage } from './pages/BypassHd';
import { DownloadPage } from './pages/DownloadPage';
import { HistoryPage } from './pages/HistoryPage';
import { PhotoHdPage } from './pages/PhotoHd';
import { PresetCatalogPage } from './pages/PresetCatalog';
import { PresetSearchPage } from './pages/PresetSearch';

interface Route {
  tab: TabId;
  audio: boolean;
}

function readRoute(): Route {
  const raw = window.location.hash.replace(/^#\/?/, '').split('?')[0]?.toLowerCase() ?? '';
  const [first = '', second = ''] = raw.split('/');
  // Legacy v1 routes (#/video, #/audio) now live inside the Download tab.
  if (first === 'video') return { tab: 'download', audio: false };
  if (first === 'audio') return { tab: 'download', audio: true };
  if (first === 'download') return { tab: 'download', audio: second === 'audio' };
  return { tab: isTabId(first) ? first : DEFAULT_TAB, audio: false };
}

function routeHash(tab: TabId, audio: boolean): string {
  return tab === 'download' && audio ? '#/download/audio' : `#/${tab}`;
}

function AppShell() {
  const [route, setRoute] = useState<Route>(() => readRoute());
  const [historyCount, setHistoryCount] = useState(() => getHistory().length);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const { toast } = useToast();
  const tabRef = useRef<TabId>(route.tab);
  tabRef.current = route.tab;

  useEffect(() => {
    const onHashChange = () => setRoute(readRoute());
    const onHistoryChange = () => setHistoryCount(getHistory().length);
    const onStorage = () => {
      setHistoryCount(getHistory().length);
      window.dispatchEvent(new CustomEvent(SAVED_EVENT));
    };
    window.addEventListener('hashchange', onHashChange);
    window.addEventListener(HISTORY_EVENT, onHistoryChange);
    window.addEventListener('storage', onStorage);
    return () => {
      window.removeEventListener('hashchange', onHashChange);
      window.removeEventListener(HISTORY_EVENT, onHistoryChange);
      window.removeEventListener('storage', onStorage);
    };
  }, []);

  const go = useCallback((tab: TabId, audio = false) => {
    const next = routeHash(tab, audio);
    if (window.location.hash === next) {
      setRoute({ tab, audio: tab === 'download' && audio });
    } else {
      window.location.hash = next;
    }
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    document.title = `${tabMeta(route.tab).label} — Editcher`;
  }, [route.tab]);

  /* Ctrl+K / Cmd+K opens the command palette from anywhere. */
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((value) => !value);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  /* Smart paste: Ctrl+V outside an input with a TikTok/YouTube link jumps to Preset with the link filled in. */
  useEffect(() => {
    const onPaste = (event: ClipboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target) {
        const tag = target.tagName;
        if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable) return;
      }
      const text = event.clipboardData?.getData('text/plain') ?? '';
      if (!text) return;
      const link = findVideoLink(text);
      if (!link) return;
      event.preventDefault();
      setPendingPresetUrl(link);
      if (tabRef.current === 'preset') {
        window.dispatchEvent(new CustomEvent<string>(PRESET_PASTE_EVENT, { detail: link }));
      }
      toast('Tautan ditempel, siap dipindai', 'info');
      go('preset');
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [go, toast]);

  const handleOpenCatalog = useCallback(
    (query?: string) => {
      if (query) {
        setPendingCatalogSearch(query);
        if (tabRef.current === 'catalog') {
          window.dispatchEvent(new CustomEvent<string>(CATALOG_SEARCH_EVENT, { detail: query }));
        }
      }
      go('catalog');
    },
    [go],
  );

  const handleReopenHistory = useCallback(
    (entry: HistoryEntry) => {
      if (entry.link && (entry.tool === 'video' || entry.tool === 'audio')) setPendingLink(entry.link);
      if (entry.link && entry.tool === 'preset') setPendingPresetUrl(entry.link);
      const meta = toolMeta(entry.tool);
      go(meta.tab, meta.audio ?? false);
    },
    [go],
  );

  const pageKey = route.tab === 'download' ? `download-${route.audio ? 'audio' : 'video'}` : route.tab;

  return (
    <div className="min-h-dvh pb-8">
      <a
        href="#konten-utama"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-lg focus:bg-emerald-400 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-obsidian"
      >
        Lewati ke konten
      </a>

      <TopBar onOpenPalette={() => setPaletteOpen(true)} onHome={() => go('preset')} />

      <div className="mx-auto w-full max-w-[1440px] px-3 sm:px-6">
        <div className="surface">
          <TabBar active={route.tab} historyCount={historyCount} onNavigate={(tab) => go(tab)} />
          <main
            id="konten-utama"
            role="tabpanel"
            aria-labelledby={`tab-${route.tab}`}
            tabIndex={-1}
            className="min-w-0 p-4 outline-none sm:p-6 lg:p-7"
          >
            <div key={pageKey} className="min-w-0">
              {route.tab === 'preset' ? <PresetSearchPage onOpenCatalog={handleOpenCatalog} /> : null}
              {route.tab === 'photo' ? <PhotoHdPage /> : null}
              {route.tab === 'bypass' ? <BypassHdPage /> : null}
              {route.tab === 'download' ? (
                <DownloadPage audio={route.audio} onModeChange={(audio) => go('download', audio)} />
              ) : null}
              {route.tab === 'catalog' ? (
                <PresetCatalogPage onOpenPreset={() => go('preset')} />
              ) : null}
              {route.tab === 'history' ? (
                <HistoryPage onOpen={(tab, audio = false) => go(tab, audio)} />
              ) : null}
            </div>
          </main>
        </div>
        <p className="mt-4 text-center text-xs leading-relaxed text-ink-faint">
          Editcher — alat preset, foto, video &amp; audio untuk kreator. Semua data tersimpan di perangkatmu.
        </p>
      </div>

      <CommandPalette
        open={paletteOpen}
        onClose={() => setPaletteOpen(false)}
        onNavigate={(tab) => go(tab)}
        onOpenCatalog={handleOpenCatalog}
        onReopenHistory={handleReopenHistory}
      />
    </div>
  );
}

export default function App() {
  return (
    <ToastProvider>
      <AppShell />
    </ToastProvider>
  );
}
