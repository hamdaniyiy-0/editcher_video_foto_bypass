import { Search } from 'lucide-react';
import { Kbd } from './ui';

export function TopBar({
  onOpenPalette,
  onHome,
}: {
  onOpenPalette: () => void;
  onHome: () => void;
}) {
  return (
    <header className="mx-auto flex h-16 w-full max-w-[1440px] items-center justify-between gap-3 px-3 sm:px-6">
      <button
        type="button"
        onClick={onHome}
        aria-label="Editcher — kembali ke tab Preset"
        className="flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap rounded-xl py-1 pr-2 text-left"
      >
        <span
          aria-hidden
          className="ec-gradient grid size-9 shrink-0 place-items-center rounded-[10px] font-display text-[13px] font-bold tracking-tight text-obsidian shadow-[0_8px_24px_-8px_rgba(16,185,129,0.75)]"
        >
          ED
        </span>
        <span className="font-display text-[20px] font-bold leading-none tracking-tight text-ink">Editcher</span>
      </button>

      <button
        type="button"
        onClick={onOpenPalette}
        aria-label="Buka Cari Cepat (Ctrl+K)"
        className="inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border border-emerald-400/20 bg-slate-850 px-3 text-sm text-ink-muted transition-colors hover:border-emerald-400/45 hover:text-ink sm:px-3.5"
      >
        <Search aria-hidden className="size-4 shrink-0 text-emerald-300" />
        <span className="font-medium text-ink">Cari Cepat</span>
        <Kbd>Ctrl K</Kbd>
      </button>
    </header>
  );
}
