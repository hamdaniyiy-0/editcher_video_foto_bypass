export type PresetType = '5MB' | 'XML' | 'Drive' | 'CapCut';
export type PresetRatio = '9:16' | '1:1' | '16:9';

export interface PresetResult {
  id: string;
  url: string;
  type: PresetType;
  ratio: PresetRatio;
  context: string;
}

export interface ExtractStats {
  /** Total preset URL mentions found in the text, including duplicates. */
  raw: number;
  /** Unique preset URLs after normalisation (tracking parameters removed). */
  unique: number;
  /** Mentions removed because they pointed to the same preset or a sub-path of it. */
  duplicates: number;
}

const ALIGHT_RE = /https?:\/\/(?:alight\.link|alightcreative\.com)\/[^\s"'<>)\]}]+/gi;
const DRIVE_RE = /https?:\/\/(?:drive\.google\.com|docs\.google\.com)\/[^\s"'<>)\]}]+/gi;
const STORAGE_RE = /https?:\/\/(?:www\.)?(?:mediafire\.com|mega\.nz|mega\.co\.nz)\/[^\s"'<>)\]}]+/gi;
const XML_RE = /https?:\/\/[^\s"'<>)\]}]+\.xml(?:[?#][^\s"'<>)\]}]*)?/gi;
const CAPCUT_RE = /https?:\/\/(?:www\.)?capcut\.com\/[^\s"'<>)\]}]+/gi;
const BARE_ALIGHT_RE = /(?:^|[\s(])alight\.link\/[A-Za-z0-9_-]+/gi;

const URL_RE = /https?:\/\/(?:[^\s"'<>)\]}]+)/gi;

const RATIO_MAP: Array<{ re: RegExp; ratio: PresetRatio }> = [
  { re: /(?:9\s*[:x/]\s*16|vertical|portrait|vertikal)/i, ratio: '9:16' },
  { re: /(?:1\s*[:x/]\s*1|square|kotak|persegi)/i, ratio: '1:1' },
  { re: /(?:16\s*[:x/]\s*9|landscape|horizontal|lanskap)/i, ratio: '16:9' },
];

/** Query parameters that only track sharing and never change which preset a URL points to. */
const TRACKING_PARAMS = new Set([
  'fbclid',
  'gclid',
  'dclid',
  'msclkid',
  'yclid',
  'twclid',
  'ttclid',
  'igshid',
  'mc_cid',
  'mc_eid',
  '_ga',
  '_gl',
  'si',
  'feature',
  'ref',
  'ref_src',
  'ref_url',
  'source',
  'usp',
  'spm',
  'share',
  'share_from',
  'share_source',
  'share_token',
  'is_from_webapp',
  'sender_device',
  'sender_web_id',
  'web_id',
]);

function isTrackingParam(key: string): boolean {
  const lower = key.toLowerCase();
  return lower.startsWith('utm_') || TRACKING_PARAMS.has(lower);
}

export function detectRatio(context: string): PresetRatio {
  for (const item of RATIO_MAP) {
    if (item.re.test(context)) return item.ratio;
  }
  return '9:16';
}

/** Cleans a preset URL: lowercase host, no `www.`, no hash, no tracking parameters, stable order. */
export function normalizePresetUrl(raw: string): string {
  let url = raw.trim().replace(/[.,;:!?)\]}]+$/g, '');
  if (!/^https?:\/\//i.test(url)) url = `https://${url}`;
  try {
    const parsed = new URL(url);
    parsed.hash = '';
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, '');
    for (const key of [...parsed.searchParams.keys()]) {
      if (isTrackingParam(key)) parsed.searchParams.delete(key);
    }
    parsed.searchParams.sort();
    if (parsed.pathname.length > 1) parsed.pathname = parsed.pathname.replace(/\/+$/, '');
    return parsed.toString();
  } catch {
    return url;
  }
}

function refineType(base: PresetType, context: string, url = ''): PresetType {
  // Host already decides the reliable formats; context only refines file/archive links.
  if (base === '5MB' || base === 'Drive' || base === 'CapCut') return base;
  // A direct .xml file stays XML even if a nearby "5MB" mention exists in the caption.
  if (/\.xml(?:[/?#]|$)/i.test(url)) return 'XML';
  const text = context.toLowerCase();
  if (/\b5\s?mb\b/.test(text)) return '5MB';
  if (/\bcapcut\b/.test(text)) return 'CapCut';
  return 'XML';
}

function contextWindow(text: string, index: number, length: number): string {
  const start = Math.max(0, index - 140);
  const end = Math.min(text.length, index + length + 140);
  return text
    .slice(start, end)
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Batch extractor: reads every preset link in a long caption/comment dump, strips tracking
 * parameters, removes duplicates and reports how many duplicates were cleaned.
 */
export function extractPresetsDetailed(input: string): { presets: PresetResult[]; stats: ExtractStats } {
  const text = input.replace(/\\u002F/gi, '/').replace(/\\\//g, '/');
  const found = new Map<string, PresetResult>();
  let rawCount = 0;
  const seenSpans: Array<[number, number]> = [];
  const patterns: Array<{ re: RegExp; base: PresetType }> = [
    { re: ALIGHT_RE, base: '5MB' },
    { re: DRIVE_RE, base: 'Drive' },
    { re: STORAGE_RE, base: 'XML' },
    { re: XML_RE, base: 'XML' },
    { re: CAPCUT_RE, base: 'CapCut' },
  ];

  for (const { re, base } of patterns) {
    re.lastIndex = 0;
    for (const match of text.matchAll(re)) {
      const raw = match[0];
      if (!raw) continue;
      const start = match.index ?? 0;
      const end = start + raw.length;
      // A single occurrence can match two patterns (e.g. a MediaFire .xml link matches
      // STORAGE_RE and XML_RE). Overlapping matches are the same mention, not a duplicate.
      if (seenSpans.some(([from, to]) => start < to && end > from)) continue;
      seenSpans.push([start, end]);
      rawCount += 1;
      const url = normalizePresetUrl(raw);
      if (found.has(url)) continue;
      const context = contextWindow(text, start, raw.length);
      found.set(url, {
        id: hashId(url),
        url,
        type: refineType(base, context, url),
        ratio: detectRatio(context),
        context,
      });
    }
  }

  if (found.size === 0) {
    for (const match of text.matchAll(BARE_ALIGHT_RE)) {
      const raw = match[0].trim();
      if (!raw) continue;
      rawCount += 1;
      const url = normalizePresetUrl(raw.startsWith('alight') ? raw : raw.replace(/^\(\s*/, ''));
      if (found.has(url)) continue;
      found.set(url, {
        id: hashId(url),
        url,
        type: '5MB',
        ratio: '9:16',
        context: contextWindow(text, match.index ?? 0, raw.length),
      });
    }
  }

  const urls = [...found.keys()];
  const deduped = [...found.values()].filter(
    (item) => !urls.some((other) => other !== item.url && other.startsWith(item.url)),
  );
  const unique = deduped.length;
  const cap = 60;
  const presets = deduped.slice(0, cap);
  return {
    presets,
    stats: {
      raw: rawCount,
      unique,
      duplicates: Math.max(0, rawCount - unique),
    },
  };
}

export function extractPresets(input: string): PresetResult[] {
  return extractPresetsDetailed(input).presets;
}

export function countLinks(text: string): number {
  const matches = text.match(URL_RE);
  return matches ? new Set(matches.map(normalizePresetUrl)).size : 0;
}

function hashId(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i += 1) {
    hash = (hash << 5) - hash + value.charCodeAt(i);
    hash |= 0;
  }
  return `p_${Math.abs(hash).toString(36)}`;
}
