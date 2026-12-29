import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { CheckCircle2, Info, TriangleAlert, X, XCircle } from 'lucide-react';

export type ToastTone = 'success' | 'info' | 'warn' | 'error';

interface ToastItem {
  id: number;
  message: string;
  tone: ToastTone;
}

interface ToastApi {
  toast: (message: string, tone?: ToastTone) => void;
}

const ToastContext = createContext<ToastApi>({ toast: () => undefined });

export function useToast(): ToastApi {
  return useContext(ToastContext);
}

const TONE_STYLE: Record<ToastTone, { icon: ReactNode; box: string }> = {
  success: { icon: <CheckCircle2 aria-hidden className="size-4 shrink-0 text-emerald-300" />, box: 'border-emerald-400/40' },
  info: { icon: <Info aria-hidden className="size-4 shrink-0 text-emerald-300" />, box: 'border-emerald-400/25' },
  warn: { icon: <TriangleAlert aria-hidden className="size-4 shrink-0 text-warn" />, box: 'border-warn/40' },
  error: { icon: <XCircle aria-hidden className="size-4 shrink-0 text-danger" />, box: 'border-danger/45' },
};

function ToastCard({ item, onClose }: { item: ToastItem; onClose: () => void }) {
  const style = TONE_STYLE[item.tone];
  return (
    <div
      role={item.tone === 'error' ? 'alert' : 'status'}
      className={`ec-toast-in pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-xl border bg-slate-850/95 px-3.5 py-2.5 text-sm text-ink shadow-[0_18px_50px_-18px_rgba(0,0,0,0.9)] backdrop-blur ${style.box}`}
    >
      <span className="mt-0.5">{style.icon}</span>
      <p className="min-w-0 flex-1 break-words leading-snug">{item.message}</p>
      <button
        type="button"
        onClick={onClose}
        aria-label="Tutup notifikasi"
        className="-my-1 -mr-1.5 grid size-8 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
      >
        <X aria-hidden className="size-3.5" />
      </button>
    </div>
  );
}

export function ToastProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const seq = useRef(0);

  const dismiss = useCallback((id: number) => {
    setItems((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const toast = useCallback(
    (message: string, tone: ToastTone = 'success') => {
      const trimmed = message.trim();
      if (!trimmed) return;
      seq.current += 1;
      const id = seq.current;
      setItems((prev) => [...prev.slice(-3), { id, message: trimmed, tone }]);
      window.setTimeout(() => dismiss(id), 4200);
    },
    [dismiss],
  );

  const api = useMemo(() => ({ toast }), [toast]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        aria-label="Notifikasi"
        className="pointer-events-none fixed inset-x-3 bottom-3 z-[80] flex flex-col items-end gap-2 sm:inset-x-auto sm:bottom-5 sm:right-5"
      >
        {items.map((item) => (
          <ToastCard key={item.id} item={item} onClose={() => dismiss(item.id)} />
        ))}
      </div>
    </ToastContext.Provider>
  );
}
