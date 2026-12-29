import {
  useEffect,
  useId,
  useRef,
  useState,
  type ButtonHTMLAttributes,
  type DragEvent,
  type ReactNode,
} from 'react';
import { createPortal } from 'react-dom';
import { Loader2, UploadCloud, X } from 'lucide-react';
import { clamp } from '../lib/utils';

type Variant = 'primary' | 'secondary' | 'ghost' | 'danger';

/** Bright emerald gradient with deep dark text (≥ 8.6:1 contrast) — used for every primary CTA. */
const CTA_CLASS =
  'bg-[linear-gradient(100deg,#10b981_0%,#34d399_100%)] font-semibold text-obsidian shadow-[0_10px_26px_-14px_rgba(52,211,153,0.85)] hover:brightness-110 hover:shadow-[0_12px_30px_-12px_rgba(52,211,153,0.95)] active:translate-y-px disabled:opacity-45 disabled:hover:brightness-100 disabled:hover:shadow-none';

const VARIANTS: Record<Variant, string> = {
  primary: CTA_CLASS,
  secondary:
    'border border-emerald-400/20 bg-slate-800/70 text-ink hover:border-emerald-400/40 hover:bg-slate-700 disabled:opacity-45',
  ghost: 'bg-transparent text-ink-muted hover:bg-white/5 hover:text-ink disabled:opacity-40',
  danger:
    'border border-danger/40 bg-danger/10 text-danger hover:bg-danger/20 disabled:opacity-45',
};

type ButtonSize = 'md' | 'sm';

const SIZES: Record<ButtonSize, string> = {
  md: 'min-h-11 rounded-xl px-4 text-sm',
  sm: 'min-h-11 rounded-lg px-3 text-xs',
};

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: ButtonSize;
  loading?: boolean;
  icon?: ReactNode;
}

export function Button({
  variant = 'secondary',
  size = 'md',
  loading = false,
  icon,
  className = '',
  children,
  disabled,
  ...rest
}: ButtonProps) {
  return (
    <button
      type="button"
      {...rest}
      disabled={disabled || loading}
      className={`inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap transition-all duration-150 disabled:cursor-not-allowed ${SIZES[size]} ${VARIANTS[variant]} ${className}`}
    >
      {loading ? <Loader2 aria-hidden className="size-4 shrink-0 animate-spin" /> : icon}
      <span className="whitespace-nowrap">{children}</span>
    </button>
  );
}

/** Primary-styled anchor for real file downloads that must stay a native link. */
export function LinkButton({
  href,
  download,
  icon,
  children,
  onClick,
  className = '',
}: {
  href: string;
  download: string;
  icon?: ReactNode;
  children: ReactNode;
  onClick?: () => void;
  className?: string;
}) {
  return (
    <a
      href={href}
      download={download}
      onClick={onClick}
      className={`inline-flex min-h-11 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-xl px-4 text-sm transition-all duration-150 active:translate-y-px ${CTA_CLASS} ${className}`}
    >
      {icon}
      <span className="whitespace-nowrap">{children}</span>
    </a>
  );
}

/** Flat page section separated by a hairline — the single workbench panel stays the only outer box. */
export function Panel({
  children,
  className = '',
  as: Tag = 'section',
}: {
  children: ReactNode;
  className?: string;
  as?: 'section' | 'div' | 'article';
}) {
  return <Tag className={`min-w-0 border-t border-emerald-400/10 pt-6 ${className}`}>{children}</Tag>;
}

export function PageHeader({
  title,
  description,
  actions,
}: {
  title: string;
  description?: string;
  actions?: ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        <h1 className="font-display text-[26px] font-bold leading-tight text-ink sm:text-[30px]">{title}</h1>
        {description ? (
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-ink-muted sm:text-[15px]">{description}</p>
        ) : null}
      </div>
      {actions ? <div className="flex max-w-full shrink-0 flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: Array<{ value: T; label: string; hint?: string }>;
  onChange: (value: T) => void;
}) {
  return (
    <div role="radiogroup" aria-label={label} className="flex flex-wrap gap-1.5">
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={`inline-flex min-h-11 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-xl border px-3.5 text-sm transition-colors ${
              active
                ? 'border-emerald-400/55 bg-emerald-500/15 font-medium text-ink shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]'
                : 'border-emerald-400/12 bg-slate-800/50 text-ink-muted hover:border-emerald-400/30 hover:text-ink'
            }`}
          >
            <span>{option.label}</span>
            {option.hint ? <span className="num text-[11px] text-ink-faint">{option.hint}</span> : null}
          </button>
        );
      })}
    </div>
  );
}

export function Slider({
  label,
  value,
  onChange,
  disabled = false,
  hint,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
  hint?: string;
}) {
  const id = useId();
  const percent = clamp(value, 0, 100);
  return (
    <div className={disabled ? 'opacity-60' : ''}>
      <div className="flex items-baseline justify-between gap-3">
        <label htmlFor={id} className="text-sm font-medium text-ink">
          {label}
        </label>
        <span className="num text-sm text-emerald-300">{percent}</span>
      </div>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={percent}
        disabled={disabled}
        onChange={(event) => onChange(Number(event.target.value))}
        className="ec-range"
        style={{ ['--fill' as string]: `${percent}%` }}
      />
      {hint ? <p className="-mt-0.5 text-xs leading-relaxed text-ink-faint">{hint}</p> : null}
    </div>
  );
}

/** Gradient progress bar; text label + percentage render below the bar. */
export function ProgressBar({
  value,
  label,
  className = '',
}: {
  value: number;
  label?: string;
  className?: string;
}) {
  const percent = Math.round(clamp(value, 0, 100));
  return (
    <div className={className}>
      <div
        role="progressbar"
        aria-label={label ?? 'Progres'}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={percent}
        className="h-2.5 w-full overflow-hidden rounded-full border border-emerald-400/15 bg-obsidian/80"
      >
        <div
          className="ec-gradient h-full rounded-full transition-[width] duration-150"
          style={{ width: `${percent}%` }}
        />
      </div>
      {label ? (
        <p className="num mt-2 text-sm text-ink-muted">
          {label} <span className="font-semibold text-emerald-300">{percent}%</span>
        </p>
      ) : null}
    </div>
  );
}

const ALERT_STYLES: Record<'error' | 'warn' | 'success' | 'info', string> = {
  error: 'border-danger/40 bg-danger/10',
  warn: 'border-warn/40 bg-warn/10',
  success: 'border-emerald-400/30 bg-emerald-500/10',
  info: 'border-emerald-400/15 bg-slate-800/50',
};

const ALERT_PREFIX: Record<'error' | 'warn' | 'success' | 'info', { text: string; className: string }> = {
  error: { text: 'Gagal:', className: 'text-danger' },
  warn: { text: 'Perhatian:', className: 'text-warn' },
  success: { text: '[OK]', className: 'text-emerald-300' },
  info: { text: 'Info:', className: 'text-ink-muted' },
};

export function Alert({
  tone,
  children,
  action,
}: {
  tone: 'error' | 'warn' | 'success' | 'info';
  children: ReactNode;
  action?: ReactNode;
}) {
  const prefix = ALERT_PREFIX[tone];
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className={`flex flex-col gap-2 rounded-xl border px-3.5 py-2.5 text-sm sm:flex-row sm:items-center sm:justify-between ${ALERT_STYLES[tone]}`}
    >
      <span className="flex min-w-0 items-start gap-2">
        <span className={`num shrink-0 font-semibold ${prefix.className}`}>{prefix.text}</span>
        <span className="min-w-0 leading-relaxed text-ink">{children}</span>
      </span>
      {action ? <div className="flex shrink-0 flex-wrap gap-2">{action}</div> : null}
    </div>
  );
}

/** Borderless empty state with a calm, neutral icon tile so it never competes with the primary CTA. */
export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 px-4 py-8 text-center">
      <div className="mb-1 grid size-11 place-items-center rounded-xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-300">
        {icon}
      </div>
      <p className="font-display text-[15px] font-semibold text-ink">{title}</p>
      <p className="max-w-md text-sm leading-relaxed text-ink-muted">{description}</p>
      {action ? <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

export function Dropzone({
  accept,
  onFile,
  title,
  hint,
  disabled = false,
}: {
  accept: string;
  onFile: (file: File) => void;
  title: string;
  hint: string;
  disabled?: boolean;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setDragging(false);
    if (disabled) return;
    const file = event.dataTransfer.files?.[0];
    if (file) onFile(file);
  };

  return (
    <div
      onDragOver={(event) => {
        event.preventDefault();
        if (!disabled) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={handleDrop}
      className={`flex flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-6 text-center transition-colors ${
        dragging ? 'border-emerald-400/70 bg-emerald-500/10' : 'border-emerald-400/20 bg-obsidian/30'
      } ${disabled ? 'opacity-60' : ''}`}
    >
      <UploadCloud aria-hidden className="size-5 text-emerald-300" />
      <p className="text-sm font-medium text-ink">{title}</p>
      <p className="text-xs leading-relaxed text-ink-faint">{hint}</p>
      <Button
        variant="secondary"
        className="mt-1.5"
        disabled={disabled}
        onClick={() => inputRef.current?.click()}
      >
        Pilih Berkas
      </Button>
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) onFile(file);
          event.target.value = '';
        }}
      />
    </div>
  );
}

export function Stat({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-ink-faint">{label}</dt>
      <dd className="num mt-0.5 text-sm text-ink">{value}</dd>
    </div>
  );
}

export function Notice({ children }: { children: ReactNode }) {
  return <p className="text-xs leading-relaxed text-ink-faint">{children}</p>;
}

export function Kbd({ children }: { children: ReactNode }) {
  return (
    <kbd className="num inline-flex shrink-0 items-center rounded-md border border-emerald-400/20 bg-obsidian/60 px-1.5 py-0.5 text-[10px] font-medium leading-none text-ink-faint">
      {children}
    </kbd>
  );
}

/** Accessible modal shell: dark backdrop, Escape to close, backdrop click to close, scroll lock. */
export function Modal({
  open,
  onClose,
  labelledBy,
  children,
  className = '',
}: {
  open: boolean;
  onClose: () => void;
  labelledBy?: string;
  children: ReactNode;
  className?: string;
}) {
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onCloseRef.current();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('keydown', onKeyDown);
      document.body.style.overflow = previousOverflow;
      previous?.focus?.();
    };
  }, [open]);

  if (!open) return null;

  // Portal to <body>: page wrappers use animated transforms (.ec-enter), which would otherwise
  // become the containing block for this fixed overlay and misplace the dialog on long pages.
  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-start justify-center overflow-y-auto bg-obsidian/75 p-4 backdrop-blur-sm sm:items-center"
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby={labelledBy}
        className={`ec-pop relative my-auto w-full max-w-lg rounded-2xl border border-emerald-400/30 bg-slate-850 p-5 shadow-[0_40px_100px_-30px_rgba(0,0,0,0.9)] ${className}`}
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Tutup dialog"
          className="absolute right-3 top-3 grid size-9 shrink-0 place-items-center rounded-lg text-ink-faint transition-colors hover:bg-white/5 hover:text-ink"
        >
          <X aria-hidden className="size-4" />
        </button>
        {children}
      </div>
    </div>,
    document.body,
  );
}
