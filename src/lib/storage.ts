import type { SavedPreset, SavedPresetInput } from './presetXml';

export type ToolId = 'preset' | 'photo' | 'bypass' | 'video' | 'audio' | 'catalog' | 'history';

export interface HistoryEntry {
  id: string;
  tool: ToolId;
  title: string;
  summary: string;
  at: number;
  link?: string;
  thumb?: string;
}

const HISTORY_KEY = 'editcher.history.v1';
const SAVED_KEY = 'editcher.savedPresets.v1';
const PENDING_KEY = 'editcher.pendingLink';
const PENDING_PRESET_KEY = 'editcher.pendingPresetUrl';
const PENDING_CATALOG_KEY = 'editcher.pendingCatalogSearch';

export const HISTORY_EVENT = 'editcher:history';
export const SAVED_EVENT = 'editcher:saved';
export const PRESET_PASTE_EVENT = 'editcher:preset-paste';
export const CATALOG_SEARCH_EVENT = 'editcher:catalog-search';

export const HISTORY_LIMIT = 150;
export const SAVED_LIMIT = 100;

function readArray<T>(key: string): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

function writeTrimmed<T>(key: string, items: T[], max: number): T[] {
  let next = items.slice(0, max);
  while (next.length > 0) {
    try {
      localStorage.setItem(key, JSON.stringify(next));
      return next;
    } catch {
      next = next.slice(0, Math.max(0, next.length - Math.ceil(next.length * 0.25) || 1));
    }
  }
  try {
    localStorage.removeItem(key);
  } catch {
    /* storage unavailable — nothing else to do */
  }
  return [];
}

function randomId(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 7)}`;
}

/* --------------------------------- Riwayat -------------------------------- */

export function getHistory(): HistoryEntry[] {
  return readArray<HistoryEntry>(HISTORY_KEY).sort((a, b) => b.at - a.at);
}

export function addHistory(entry: Omit<HistoryEntry, 'id' | 'at'> & { at?: number }): void {
  const item: HistoryEntry = {
    ...entry,
    id: randomId('h'),
    at: entry.at ?? Date.now(),
  };
  const next = writeTrimmed(HISTORY_KEY, [item, ...getHistory()], HISTORY_LIMIT);
  notifyHistory(next.length);
}

export function removeHistory(id: string): void {
  const next = getHistory().filter((item) => item.id !== id);
  writeTrimmed(HISTORY_KEY, next, HISTORY_LIMIT);
  notifyHistory(next.length);
}

export function clearHistory(): void {
  writeTrimmed(HISTORY_KEY, [], HISTORY_LIMIT);
  notifyHistory(0);
}

/** Replaces the whole history list (used by restore). */
export function writeHistory(items: HistoryEntry[]): void {
  const sorted = [...items].sort((a, b) => b.at - a.at);
  const next = writeTrimmed(HISTORY_KEY, sorted, HISTORY_LIMIT);
  notifyHistory(next.length);
}

function notifyHistory(count: number): void {
  window.dispatchEvent(new CustomEvent<number>(HISTORY_EVENT, { detail: count }));
}

/* ------------------------------ Preset tersimpan --------------------------- */

function normalizeSaved(preset: SavedPreset): SavedPreset {
  const note = typeof preset.note === 'string' && preset.note.trim() ? preset.note.trim().slice(0, 280) : undefined;
  const bpm =
    typeof preset.bpm === 'number' && Number.isFinite(preset.bpm)
      ? Math.min(400, Math.max(30, Math.round(preset.bpm)))
      : undefined;
  return { ...preset, note, bpm };
}

export function getSavedPresets(): SavedPreset[] {
  return readArray<SavedPreset>(SAVED_KEY).map(normalizeSaved).sort((a, b) => b.savedAt - a.savedAt);
}

export function savePreset(input: SavedPresetInput): boolean {
  const existing = getSavedPresets().find((item) => item.url === input.url);
  if (existing) return false;
  const item: SavedPreset = normalizeSaved({
    ...input,
    id: input.id ?? randomId('s'),
    savedAt: Date.now(),
  });
  writeTrimmed(SAVED_KEY, [item, ...getSavedPresets()], SAVED_LIMIT);
  notifySaved();
  return true;
}

export type SavedPresetPatch = Partial<Pick<SavedPreset, 'title' | 'note' | 'bpm' | 'category' | 'author'>>;

/** Inline edit for saved presets (BPM / note). Returns false when the preset no longer exists. */
export function updateSavedPreset(id: string, patch: SavedPresetPatch): boolean {
  const current = getSavedPresets();
  const index = current.findIndex((item) => item.id === id);
  if (index < 0) return false;
  const merged = normalizeSaved({ ...current[index], ...patch });
  const next = [...current];
  next[index] = merged;
  writeTrimmed(SAVED_KEY, next, SAVED_LIMIT);
  notifySaved();
  return true;
}

export function removeSavedPreset(id: string): void {
  writeTrimmed(SAVED_KEY, getSavedPresets().filter((item) => item.id !== id), SAVED_LIMIT);
  notifySaved();
}

/** Replaces the whole saved-preset list (used by restore). */
export function writeSavedPresets(items: SavedPreset[]): void {
  const sorted = [...items].map(normalizeSaved).sort((a, b) => b.savedAt - a.savedAt);
  writeTrimmed(SAVED_KEY, sorted, SAVED_LIMIT);
  notifySaved();
}

function notifySaved(): void {
  window.dispatchEvent(new CustomEvent(SAVED_EVENT));
}

/* ----------------------------- Tautan tertunda ----------------------------- */

function setSession(key: string, value: string): void {
  try {
    sessionStorage.setItem(key, value);
  } catch {
    /* sessionStorage can be blocked; the receiver falls back to the empty tool */
  }
}

function takeSession(key: string): string {
  try {
    const value = sessionStorage.getItem(key) ?? '';
    if (value) sessionStorage.removeItem(key);
    return value;
  } catch {
    return '';
  }
}

export function setPendingLink(link: string): void {
  setSession(PENDING_KEY, link);
}

export function takePendingLink(): string {
  return takeSession(PENDING_KEY);
}

export function setPendingPresetUrl(url: string): void {
  setSession(PENDING_PRESET_KEY, url);
}

export function takePendingPresetUrl(): string {
  return takeSession(PENDING_PRESET_KEY);
}

export function setPendingCatalogSearch(query: string): void {
  setSession(PENDING_CATALOG_KEY, query);
}

export function takePendingCatalogSearch(): string {
  return takeSession(PENDING_CATALOG_KEY);
}
