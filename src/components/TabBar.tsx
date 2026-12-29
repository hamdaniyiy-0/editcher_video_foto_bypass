import { TABS, type TabId } from './nav';

export function TabBar({
  active,
  historyCount,
  onNavigate,
}: {
  active: TabId;
  historyCount: number;
  onNavigate: (tab: TabId) => void;
}) {
  return (
    <nav aria-label="Tab alat Editcher" className="border-b border-emerald-400/10 px-2 py-2 sm:px-3 sm:py-3">
      <div className="ec-no-scrollbar overflow-x-auto rounded-xl border border-emerald-400/15 bg-obsidian/60 p-1">
        <div role="tablist" aria-label="Alat Editcher" className="flex min-w-max items-center gap-1">
          {TABS.map((tab) => {
            const Icon = tab.icon;
            const isActive = tab.id === active;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-${tab.id}`}
                aria-selected={isActive}
                aria-controls="konten-utama"
                onClick={() => onNavigate(tab.id)}
                className={`inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap rounded-lg border px-3.5 font-display text-sm font-semibold transition-colors sm:px-4 ${
                  isActive
                    ? 'border-emerald-400/55 bg-[linear-gradient(180deg,rgba(52,211,153,0.24),rgba(34,211,238,0.10))] text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]'
                    : 'border-transparent text-ink-muted hover:bg-white/[0.04] hover:text-ink'
                }`}
              >
                <Icon
                  aria-hidden
                  className={`size-4 shrink-0 ${isActive ? 'text-emerald-300' : 'text-ink-faint'}`}
                />
                {tab.label}{' '}
                {tab.id === 'history' ? (
                  <span
                    aria-label={`${historyCount} entri`}
                    className={`num grid min-w-6 shrink-0 place-items-center rounded-md border px-1.5 py-0.5 text-[11px] font-medium leading-none ${
                      isActive
                        ? 'border-emerald-400/40 bg-obsidian/50 text-emerald-200'
                        : 'border-emerald-400/15 bg-obsidian/50 text-ink-muted'
                    }`}
                  >
                    {historyCount}
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>
      </div>
    </nav>
  );
}
