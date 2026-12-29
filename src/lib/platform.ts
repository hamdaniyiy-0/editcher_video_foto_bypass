export type LinkPlatform = 'tiktok' | 'youtube' | 'shorts' | 'other';

export const PLATFORM_LABEL: Record<LinkPlatform, string> = {
  tiktok: 'TikTok',
  youtube: 'YouTube',
  shorts: 'Shorts',
  other: 'URL Lain',
};

function parseLooseUrl(raw: string): URL | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    return new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
  } catch {
    return null;
  }
}

/** Returns the platform label for a typed/pasted URL, or null when it is not a URL yet. */
export function detectLinkPlatform(raw: string): LinkPlatform | null {
  const value = raw.trim();
  if (!value || /\s/.test(value)) return null;
  const url = parseLooseUrl(value);
  if (!url || !/^https?:$/.test(url.protocol)) return null;
  const host = url.hostname.toLowerCase().replace(/^www\./, '');
  if (!host.includes('.')) return null;
  if (host === 'tiktok.com' || host.endsWith('.tiktok.com')) return 'tiktok';
  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com')) {
    return url.pathname.startsWith('/shorts/') ? 'shorts' : 'youtube';
  }
  return 'other';
}

/**
 * Finds the first TikTok / YouTube link inside arbitrary pasted text.
 * Used by the page-level smart paste handler; returns '' when nothing matches.
 */
export function findVideoLink(text: string): string {
  const candidates = text.match(/(?:https?:\/\/)?(?:[a-z0-9-]+\.)*(?:tiktok\.com|youtube\.com|youtu\.be)\/[^\s<>"']*/gi) ?? [];
  for (const candidate of candidates) {
    const trimmed = candidate.replace(/[.,;:!?)\]}]+$/g, '');
    const platform = detectLinkPlatform(trimmed);
    if (platform === 'tiktok' || platform === 'youtube' || platform === 'shorts') {
      return /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    }
  }
  return '';
}

/** Extracts an optional BPM number (30–400) from a free-form note such as "128 BPM · cocok transition". */
export function parseBpmFromNote(note: string): number | undefined {
  const match = /(\d{2,3})\s*bpm/i.exec(note) ?? /\bbpm\s*[:=]?\s*(\d{2,3})\b/i.exec(note) ?? /\b(\d{2,3})\b/.exec(note);
  if (!match) return undefined;
  const value = Number(match[1]);
  if (!Number.isFinite(value)) return undefined;
  return Math.min(400, Math.max(30, Math.round(value)));
}
