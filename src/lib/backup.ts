import type { PresetRatio, PresetType } from './presetParser';
import type { SavedPreset } from './presetXml';
import {
  HISTORY_LIMIT,
  SAVED_LIMIT,
  getHistory,
  getSavedPresets,
  writeHistory,
  writeSavedPresets,
  type HistoryEntry,
  type ToolId,
} from './storage';

export const BACKUP_SCHEMA_VERSION = 1;

export interface BackupFile {
  app: 'editcher';
  schemaVersion: 1;
  exportedAt: string;
  savedPresets: SavedPreset[];
  history: HistoryEntry[];
}

export interface BackupData {
  savedPresets: SavedPreset[];
  history: HistoryEntry[];
}

export type ParseBackupResult =
  | { ok: true; data: BackupData; skipped: number }
  | { ok: false; error: string };

const TYPES: PresetType[] = ['5MB', 'XML', 'Drive', 'CapCut'];
const RATIOS: PresetRatio[] = ['9:16', '1:1', '16:9'];
const TOOLS: ToolId[] = ['preset', 'photo', 'bypass', 'video', 'audio', 'catalog', 'history'];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function safeHttpUrl(value: unknown, max = 1000): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > max) return null;
  try {
    const parsed = new URL(trimmed);
    return /^https?:$/.test(parsed.protocol) ? trimmed : null;
  } catch {
    return null;
  }
}

function cleanId(value: unknown, prefix: string): string {
  if (typeof value === 'string' && /^[A-Za-z0-9_-]{3,80}$/.test(value)) return value;
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

function timestamp(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 && value < 8_640_000_000_000_000
    ? Math.round(value)
    : fallback;
}

function sanitizeSaved(raw: unknown, now: number): SavedPreset | null {
  if (!isRecord(raw)) return null;
  const url = safeHttpUrl(raw.url);
  if (!url) return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 140) : '';
  if (!title) return null;
  const author = typeof raw.author === 'string' && raw.author.trim() ? raw.author.trim().slice(0, 80) : 'Tidak diketahui';
  const category = typeof raw.category === 'string' && raw.category.trim() ? raw.category.trim().slice(0, 40) : 'Simpanan';
  const type: PresetType = TYPES.includes(raw.type as PresetType) ? (raw.type as PresetType) : 'XML';
  const ratio: PresetRatio = RATIOS.includes(raw.ratio as PresetRatio) ? (raw.ratio as PresetRatio) : '9:16';
  const note = typeof raw.note === 'string' && raw.note.trim() ? raw.note.trim().slice(0, 280) : undefined;
  const bpm =
    typeof raw.bpm === 'number' && Number.isFinite(raw.bpm)
      ? Math.min(400, Math.max(30, Math.round(raw.bpm)))
      : undefined;
  return {
    id: cleanId(raw.id, 's'),
    title,
    author,
    category,
    type,
    ratio,
    url,
    note,
    bpm,
    savedAt: timestamp(raw.savedAt, now),
  };
}

function sanitizeHistory(raw: unknown, now: number): HistoryEntry | null {
  if (!isRecord(raw)) return null;
  const tool = TOOLS.includes(raw.tool as ToolId) ? (raw.tool as ToolId) : null;
  if (!tool) return null;
  const title = typeof raw.title === 'string' && raw.title.trim() ? raw.title.trim().slice(0, 200) : 'Aktivitas';
  const summary = typeof raw.summary === 'string' ? raw.summary.trim().slice(0, 300) : '';
  const link = safeHttpUrl(raw.link) ?? undefined;
  const thumb =
    typeof raw.thumb === 'string' && raw.thumb.startsWith('data:image/') && raw.thumb.length <= 200_000
      ? raw.thumb
      : undefined;
  return {
    id: cleanId(raw.id, 'h'),
    tool,
    title,
    summary,
    at: timestamp(raw.at, now),
    link,
    thumb,
  };
}

function dedupeSaved(items: SavedPreset[]): SavedPreset[] {
  const seen = new Set<string>();
  const out: SavedPreset[] = [];
  for (const item of items) {
    if (seen.has(item.url)) continue;
    seen.add(item.url);
    out.push(item);
    if (out.length >= SAVED_LIMIT) break;
  }
  return out;
}

function dedupeHistory(items: HistoryEntry[]): HistoryEntry[] {
  const seen = new Set<string>();
  const out: HistoryEntry[] = [];
  for (const item of items) {
    if (seen.has(item.id)) continue;
    seen.add(item.id);
    out.push(item);
    if (out.length >= HISTORY_LIMIT) break;
  }
  return out;
}

export function buildBackup(): BackupFile {
  const saved = getSavedPresets();
  return {
    app: 'editcher',
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    savedPresets: saved.map((item) => ({
      id: item.id,
      title: item.title,
      author: item.author,
      category: item.category,
      type: item.type,
      ratio: item.ratio,
      url: item.url,
      note: item.note,
      bpm: item.bpm,
      savedAt: item.savedAt,
    })),
    history: getHistory(),
  };
}

/** Strict, defensive backup parser. Never throws; reports a user-facing Indonesian error instead. */
export function parseBackup(text: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    return { ok: false, error: 'Berkas bukan JSON yang valid atau rusak, jadi tidak dapat diimpor.' };
  }
  if (!isRecord(parsed)) {
    return { ok: false, error: 'Struktur backup tidak dikenali. Pilih berkas backup Editcher (.json).' };
  }
  if (parsed.app !== undefined && parsed.app !== 'editcher') {
    return { ok: false, error: 'Berkas ini bukan backup Editcher.' };
  }
  if (parsed.schemaVersion !== BACKUP_SCHEMA_VERSION) {
    return { ok: false, error: 'Versi backup tidak didukung. Hanya backup dengan schemaVersion 1 yang bisa diimpor.' };
  }
  if (!Array.isArray(parsed.savedPresets) || !Array.isArray(parsed.history)) {
    return { ok: false, error: 'Struktur backup tidak lengkap: daftar preset atau riwayat tidak ditemukan.' };
  }
  const now = Date.now();
  let skipped = 0;
  const saved: SavedPreset[] = [];
  for (const raw of parsed.savedPresets) {
    const item = sanitizeSaved(raw, now);
    if (item) saved.push(item);
    else skipped += 1;
  }
  const history: HistoryEntry[] = [];
  for (const raw of parsed.history) {
    const item = sanitizeHistory(raw, now);
    if (item) history.push(item);
    else skipped += 1;
  }
  return {
    ok: true,
    data: { savedPresets: dedupeSaved(saved), history: dedupeHistory(history) },
    skipped,
  };
}

/** Adds incoming records to local data without creating duplicates. */
export function mergeBackupData(incoming: BackupData): { addedSaved: number; addedHistory: number } {
  const currentSaved = getSavedPresets();
  const savedUrls = new Set(currentSaved.map((item) => item.url));
  const savedIds = new Set(currentSaved.map((item) => item.id));
  const mergedSaved = [...currentSaved];
  let addedSaved = 0;
  for (const item of incoming.savedPresets) {
    if (savedUrls.has(item.url)) continue;
    let id = item.id;
    if (savedIds.has(id)) id = `s_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    savedUrls.add(item.url);
    savedIds.add(id);
    mergedSaved.push({ ...item, id });
    addedSaved += 1;
  }
  writeSavedPresets(mergedSaved);

  const currentHistory = getHistory();
  const historyIds = new Set(currentHistory.map((item) => item.id));
  const mergedHistory = [...currentHistory];
  let addedHistory = 0;
  for (const item of incoming.history) {
    if (historyIds.has(item.id)) continue;
    let id = item.id;
    if (historyIds.has(id)) id = `h_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
    historyIds.add(id);
    mergedHistory.push({ ...item, id });
    addedHistory += 1;
  }
  writeHistory(mergedHistory);
  return { addedSaved, addedHistory };
}

/** Replaces all local data with the backup contents. */
export function replaceBackupData(incoming: BackupData): { saved: number; history: number } {
  writeSavedPresets(incoming.savedPresets);
  writeHistory(incoming.history);
  return { saved: incoming.savedPresets.length, history: incoming.history.length };
}

export function backupFileName(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `editcher-backup-${year}-${month}-${day}.json`;
}
