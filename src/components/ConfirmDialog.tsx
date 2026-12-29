import { useId, type ReactNode } from 'react';
import { Modal } from './ui';

/** In-app confirmation dialog (replaces window.confirm). Callers pass their own action buttons. */
export function ConfirmDialog({
  open,
  title,
  children,
  actions,
  onCancel,
}: {
  open: boolean;
  title: string;
  children: ReactNode;
  actions: ReactNode;
  onCancel: () => void;
}) {
  const titleId = useId();
  return (
    <Modal open={open} onClose={onCancel} labelledBy={titleId} className="max-w-md">
      <h2 id={titleId} className="pr-10 font-display text-lg font-semibold leading-snug text-ink">
        {title}
      </h2>
      <div className="mt-2 space-y-3 text-sm leading-relaxed text-ink-muted">{children}</div>
      <div className="mt-5 flex flex-wrap justify-end gap-2">{actions}</div>
    </Modal>
  );
}
