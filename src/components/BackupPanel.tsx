import { useRef, useState } from 'react';
import { Download, HardDriveDownload, Upload } from 'lucide-react';
import { ConfirmDialog } from './ConfirmDialog';
import { useToast } from './Toast';
import { Alert, Button } from './ui';
import {
  backupFileName,
  buildBackup,
  mergeBackupData,
  parseBackup,
  replaceBackupData,
  type BackupData,
} from '../lib/backup';
import { downloadBlob } from '../lib/utils';

const MAX_BACKUP_BYTES = 3_000_000;

interface PendingImport {
  data: BackupData;
  skipped: number;
  fileName: string;
}

/**
 * Backup & Restore panel. Used full-size at the top of Riwayat and compact in Katalog.
 * Export is always available; import always asks how to apply the data (merge or replace).
 */
export function BackupPanel({ compact = false }: { compact?: boolean }) {
  const { toast } = useToast();
  const inputRef = useRef<HTMLInputElement>(null);
  const [pending, setPending] = useState<PendingImport | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const handleExport = () => {
    try {
      const backup = buildBackup();
      const text = JSON.stringify(backup, null, 2);
      downloadBlob(new Blob([text], { type: 'application/json;charset=utf-8' }), backupFileName());
      toast('Backup berhasil diunduh');
    } catch {
      toast('Backup gagal dibuat. Coba lagi.', 'error');
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (file.size > MAX_BACKUP_BYTES) {
      setError('Berkas terlalu besar untuk backup Editcher (maksimal 3 MB).');
      setPending(null);
      return;
    }
    setBusy(true);
    try {
      const text = await file.text();
      const result = parseBackup(text);
      if (!result.ok) {
        setPending(null);
        setError(result.error);
        toast(result.error, 'error');
        return;
      }
      if (result.data.savedPresets.length === 0 && result.data.history.length === 0) {
        setPending(null);
        setError('Backup valid, tetapi tidak berisi preset atau riwayat yang bisa diimpor.');
        toast('Backup kosong — tidak ada data untuk diimpor', 'warn');
        return;
      }
      setPending({ data: result.data, skipped: result.skipped, fileName: file.name });
    } catch {
      setPending(null);
      setError('Berkas tidak dapat dibaca. Pastikan berkas backup Editcher (.json) tidak rusak.');
      toast('Berkas backup tidak dapat dibaca', 'error');
    } finally {
      setBusy(false);
    }
  };

  const applyMerge = () => {
    if (!pending) return;
    const { addedSaved, addedHistory } = mergeBackupData(pending.data);
    setPending(null);
    toast(
      addedSaved + addedHistory > 0
        ? `Backup digabungkan: ${addedSaved} preset & ${addedHistory} riwayat baru`
        : 'Data sudah lengkap — tidak ada duplikat yang ditambahkan',
      'success',
    );
  };

  const applyReplace = () => {
    if (!pending) return;
    const { saved, history } = replaceBackupData(pending.data);
    setPending(null);
    toast(`Data diganti: ${saved} preset & ${history} riwayat`, 'success');
  };

  return (
    <section
      aria-label="Backup dan Restore"
      className={
        compact
          ? 'flex min-w-0 flex-col gap-3 border-t border-emerald-400/10 pt-6 sm:flex-row sm:items-center sm:justify-between'
          : 'min-w-0 space-y-3 border-t border-emerald-400/10 pt-6'
      }
    >
      <div className="flex min-w-0 items-start gap-3">
        <span
          aria-hidden
          className="grid size-10 shrink-0 place-items-center rounded-xl border border-emerald-400/20 bg-emerald-500/10 text-emerald-300"
        >
          <HardDriveDownload className="size-4" />
        </span>
        <div className="min-w-0">
          <h2 className="font-display text-base font-semibold text-ink">Backup &amp; Restore</h2>
          <p className="mt-0.5 text-sm leading-relaxed text-ink-muted">
            {compact
              ? 'Cadangkan Katalog & Riwayat ke satu berkas JSON, atau pulihkan dari backup.'
              : 'Simpan Katalog (termasuk BPM & catatan) dan Riwayat ke satu berkas JSON, lalu pulihkan kapan saja di perangkat ini.'}
          </p>
        </div>
      </div>

      <div className={`flex flex-wrap gap-2 ${compact ? 'shrink-0' : ''}`}>
        <Button
          variant={compact ? 'secondary' : 'primary'}
          icon={<Download aria-hidden className="size-4" />}
          onClick={handleExport}
        >
          Unduh Backup (.json)
        </Button>
        <Button
          loading={busy}
          icon={<Upload aria-hidden className="size-4" />}
          onClick={() => inputRef.current?.click()}
        >
          Impor Backup
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept=".json,application/json"
          className="hidden"
          aria-label="Pilih berkas backup JSON"
          onChange={(event) => {
            const file = event.target.files?.[0];
            void handleFile(file);
            event.target.value = '';
          }}
        />
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}

      <ConfirmDialog
        open={Boolean(pending)}
        title="Impor backup Editcher?"
        onCancel={() => setPending(null)}
        actions={
          <>
            <Button onClick={() => setPending(null)}>Batal</Button>
            <Button variant="secondary" onClick={applyMerge}>
              Gabungkan Data
            </Button>
            <Button variant="danger" onClick={applyReplace}>
              Ganti Semua Data
            </Button>
          </>
        }
      >
        {pending ? (
          <>
            <p>
              Berkas <span className="font-medium text-ink">{pending.fileName}</span> berisi{' '}
              <span className="num font-medium text-ink">{pending.data.savedPresets.length} preset</span> dan{' '}
              <span className="num font-medium text-ink">{pending.data.history.length} riwayat</span>.
            </p>
            <ul className="list-disc space-y-1 pl-5 text-[13px]">
              <li>
                <span className="font-medium text-ink">Gabungkan Data</span> — tambahkan data baru dan lewati duplikat (tautan preset &amp; ID riwayat yang sama).
              </li>
              <li>
                <span className="font-medium text-ink">Ganti Semua Data</span> — hapus Katalog dan Riwayat saat ini, lalu ganti dengan isi backup.
              </li>
            </ul>
            {pending.skipped > 0 ? (
              <p className="text-xs text-warn">
                {pending.skipped} entri tidak valid di berkas ini akan dilewati.
              </p>
            ) : null}
          </>
        ) : null}
      </ConfirmDialog>
    </section>
  );
}
