import type { PresetRatio, PresetType } from './presetParser';

export interface ApiPreset {
  url: string;
  type: PresetType;
  ratio: PresetRatio;
  context: string;
}

export interface ScanResponse {
  ok: boolean;
  platform: 'tiktok' | 'youtube' | 'other';
  title: string;
  author: string;
  coverUrl?: string;
  rawText: string;
  presets: ApiPreset[];
  elapsedMs?: number;
  warning?: string;
  error?: string;
}

export interface TikTokResolveResponse {
  ok: boolean;
  id?: string;
  title?: string;
  author?: string;
  authorAvatar?: string;
  durationSec?: number;
  coverUrl?: string;
  hdPlayUrl?: string;
  playUrl?: string;
  musicUrl?: string;
  musicTitle?: string;
  musicAuthor?: string;
  error?: string;
}

async function readJson<T>(response: Response): Promise<T> {
  const text = await response.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Respons server tidak valid (HTTP ${response.status}).`);
  }
}

async function postJson<T>(url: string, body: unknown, timeoutMs = 30000): Promise<T> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: controller.signal,
    });
    const data = await readJson<T & { error?: string }>(response);
    if (!response.ok) {
      throw new Error(data.error ?? `Permintaan gagal (HTTP ${response.status}).`);
    }
    return data;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('Permintaan melebihi batas waktu. Periksa koneksi lalu coba lagi.');
    }
    throw error;
  } finally {
    window.clearTimeout(timer);
  }
}

export function scanPresetLink(url: string): Promise<ScanResponse> {
  return postJson<ScanResponse>('/api/preset/scan', { url }, 35000);
}

export function resolveTikTok(url: string): Promise<TikTokResolveResponse> {
  return postJson<TikTokResolveResponse>('/api/tiktok/resolve', { url }, 35000);
}

export function proxyUrl(url: string, filename: string, mode: 'download' | 'stream'): string {
  const params = new URLSearchParams({ url, filename, mode });
  return `/api/media/proxy?${params.toString()}`;
}

export function isTikTokUrl(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    if (!/^https?:$/.test(parsed.protocol)) return false;
    return /(^|\.)(tiktok\.com)$/i.test(parsed.hostname);
  } catch {
    return false;
  }
}

export function isSupportedLink(value: string): boolean {
  try {
    const parsed = new URL(value.trim());
    return /^https?:$/.test(parsed.protocol);
  } catch {
    return false;
  }
}
