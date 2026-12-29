import express, { type NextFunction, type Request, type Response as ExpressResponse } from 'express';
import net from 'node:net';
import path from 'node:path';
import { Readable } from 'node:stream';
import { fileURLToPath } from 'node:url';
import { extractPresets } from './src/lib/presetParser';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

const BROWSER_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';

class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const parts = ip.split('.').map(Number);
    const [a, b] = parts;
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a >= 224) return true;
    return false;
  }
  if (net.isIPv6(ip)) {
    const value = ip.toLowerCase();
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(value);
    if (mapped) return isPrivateIp(mapped[1]);
    if (value === '::1' || value === '::') return true;
    if (value.startsWith('fe80') || value.startsWith('fc') || value.startsWith('fd')) return true;
    return false;
  }
  return false;
}

// shortcut: hostname and literal-IP checks only; DNS rebinding via a public name is not covered.
function isBlockedHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.$/, '');
  if (!host) return true;
  if (host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local')) return true;
  if (host.includes(':')) return isPrivateIp(host);
  if (net.isIP(host)) return isPrivateIp(host);
  return false;
}

function assertSafePublicUrl(rawUrl: unknown, httpsOnly = false): URL {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) {
    throw new HttpError(400, 'Parameter url wajib diisi.');
  }
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new HttpError(400, 'Format URL tidak valid.');
  }
  const allowed = httpsOnly ? ['https:'] : ['http:', 'https:'];
  if (!allowed.includes(parsed.protocol)) {
    throw new HttpError(400, httpsOnly ? 'Hanya URL https: yang diizinkan.' : 'Protokol tidak diizinkan. Gunakan http: atau https:.');
  }
  if (parsed.username || parsed.password) {
    throw new HttpError(400, 'URL dengan kredensial tidak diizinkan.');
  }
  if (isBlockedHost(parsed.hostname)) {
    throw new HttpError(400, 'Alamat lokal atau IP privat tidak diizinkan.');
  }
  return parsed;
}

function detectPlatform(hostname: string): 'tiktok' | 'youtube' | 'other' {
  const host = hostname.toLowerCase();
  if (/(^|\.)tiktok\.com$/.test(host)) return 'tiktok';
  if (/(^|\.)(youtube\.com|youtu\.be)$/.test(host)) return 'youtube';
  return 'other';
}

function isTikTokHost(hostname: string): boolean {
  return /(^|\.)tiktok\.com$/i.test(hostname);
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal, redirect: 'follow' });
  } finally {
    clearTimeout(timer);
  }
}

function decodeEntities(value: string): string {
  return value
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#0*39;|&#x0*27;|&apos;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/&#x([0-9a-f]+);/gi, (_, hex: string) => safeFromCodePoint(parseInt(hex, 16)))
    .replace(/&#(\d+);/g, (_, dec: string) => safeFromCodePoint(parseInt(dec, 10)));
}

function safeFromCodePoint(code: number): string {
  try {
    return Number.isFinite(code) ? String.fromCodePoint(code) : '';
  } catch {
    return '';
  }
}

function extractMetaTags(html: string): Record<string, string> {
  const result: Record<string, string> = {};
  const tags = html.match(/<meta\b[^>]*>/gi) ?? [];
  for (const tag of tags) {
    const key = /(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1];
    const content = /content\s*=\s*(["'])([\s\S]*?)\1/i.exec(tag)?.[2];
    if (key && content !== undefined) {
      const lower = key.toLowerCase();
      if (!(lower in result)) result[lower] = decodeEntities(content).trim();
    }
  }
  return result;
}

function htmlToText(html: string, maxLength: number): string {
  const stripped = html
    .replace(/<script\b[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style\b[\s\S]*?<\/style>/gi, ' ')
    .replace(/<noscript\b[\s\S]*?<\/noscript>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return decodeEntities(stripped).replace(/\s+/g, ' ').trim().slice(0, maxLength);
}

function extractHrefs(html: string): string {
  const hrefs: string[] = [];
  const matches = html.matchAll(/href\s*=\s*(["'])([\s\S]*?)\1/gi);
  for (const match of matches) {
    const value = decodeEntities(match[2] ?? '').trim();
    if (/^(https?:)?\/\//i.test(value) || /\.xml(\?|$)/i.test(value)) {
      hrefs.push(value.startsWith('//') ? `https:${value}` : value);
    }
  }
  return hrefs.join('\n').slice(0, 120_000);
}

function cleanString(value: unknown, max = 300): string {
  return typeof value === 'string' ? value.replace(/\s+/g, ' ').trim().slice(0, max) : '';
}

function sanitizeFilename(raw: unknown, fallback: string): string {
  const value = typeof raw === 'string' ? raw : '';
  const clean = value
    .normalize('NFKD')
    .replace(/[^\w.\- ]+/g, '')
    .trim()
    .replace(/\s+/g, '-')
    .slice(0, 100);
  return clean || fallback;
}

function absolutizeTikWm(value: unknown): string {
  const raw = typeof value === 'string' ? value.trim() : '';
  if (!raw) return '';
  if (raw.startsWith('//')) return `https:${raw}`;
  if (raw.startsWith('/')) return `https://www.tikwm.com${raw}`;
  if (raw.startsWith('http://')) return `https://${raw.slice('http://'.length)}`;
  return raw;
}

function sendError(res: ExpressResponse, error: unknown, fallbackStatus = 500): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (error instanceof HttpError) {
    res.status(error.status).json({ ok: false, error: error.message });
    return;
  }
  const aborted = error instanceof Error && (error.name === 'AbortError' || error.name === 'TimeoutError');
  res.status(aborted ? 504 : fallbackStatus).json({
    ok: false,
    error: aborted
      ? 'Permintaan ke server tujuan melebihi batas waktu. Coba lagi.'
      : 'Terjadi kesalahan di server Editcher. Coba lagi.',
  });
}

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

app.post('/api/preset/scan', async (req: Request, res: ExpressResponse) => {
  try {
    const startedAt = Date.now();
    const target = assertSafePublicUrl(req.body?.url);
    const platform = detectPlatform(target.hostname);
    const warnings: string[] = [];
    let title = '';
    let author = '';
    let coverUrl = '';
    let rawText = '';
    let blocked = false;

    const headers: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      'Accept-Language': 'id-ID,id;q=0.9,en-US;q=0.8,en;q=0.7',
    };

    if (platform === 'tiktok' || platform === 'youtube') {
      const oembedUrl =
        platform === 'tiktok'
          ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(target.toString())}`
          : `https://www.youtube.com/oembed?url=${encodeURIComponent(target.toString())}&format=json`;
      try {
        const response = await fetchWithTimeout(oembedUrl, { headers }, 8000);
        if (response.ok) {
          const data = (await response.json()) as { title?: unknown; author_name?: unknown; thumbnail_url?: unknown };
          title = cleanString(data.title);
          author = cleanString(data.author_name, 120);
          const thumb = cleanString(data.thumbnail_url, 600);
          if (/^https?:\/\//i.test(thumb)) coverUrl = thumb;
        }
      } catch {
        warnings.push('Metadata oEmbed tidak dapat diambil.');
      }
    }

    try {
      const response = await fetchWithTimeout(
        target.toString(),
        {
          headers: {
            ...headers,
            Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
          },
        },
        8000,
      );

      if (response.status === 403 || response.status === 429) {
        blocked = true;
      } else if (response.ok) {
        const html = (await response.text()).slice(0, 1_500_000);
        const meta = extractMetaTags(html);
        const htmlTitle = htmlToText(/<title\b[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? '', 300);
        const looksBlocked =
          /<title\b[^>]*>[^<]*(captcha|verify|security check|just a moment)/i.test(html) ||
          /id\s*=\s*["']captcha/i.test(html);
        const commentsClosed =
          /comments?\s+(are|is|have been|has been)?\s*(turned off|disabled|closed|off)/i.test(html) ||
          /komentar\s+(dinonaktifkan|dimatikan|ditutup)/i.test(html);
        if (looksBlocked || commentsClosed) {
          blocked = true;
        } else {
          title = title || cleanString(meta['og:title']) || cleanString(meta['twitter:title']) || htmlTitle || title;
          author =
            author ||
            cleanString(meta['author']) ||
            cleanString(meta['og:site_name'] && platform === 'other' ? meta['article:author'] : meta['article:author'], 120);
          const description = cleanString(
            [meta['og:description'], meta['description'], meta['twitter:description']].filter(Boolean).join(' \n '),
            4000,
          );
          const hrefText = extractHrefs(html);
          const bodyText = htmlToText(html, 60_000);
          if (!coverUrl) {
            const ogImage = cleanString(meta['og:image'] || meta['twitter:image'], 600);
            if (/^https?:\/\//i.test(ogImage)) coverUrl = ogImage;
          }
          rawText = [title, author, description, hrefText, bodyText].filter(Boolean).join('\n').slice(0, 120_000);
        }
      } else {
        warnings.push(`Halaman mengembalikan HTTP ${response.status}.`);
      }
    } catch {
      warnings.push('Halaman target tidak dapat diakses dari server.');
    }

    if (!coverUrl && platform === 'youtube') {
      const videoId = /(?:[?&]v=|\/shorts\/|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/.exec(target.toString())?.[1];
      if (videoId) coverUrl = `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`;
    }

    const presets = extractPresets(rawText).map((item) => ({
      url: item.url,
      type: item.type,
      ratio: item.ratio,
      context: item.context,
    }));

    if (blocked) {
      warnings.push(
        'Platform menolak akses otomatis (HTTP 403/429, captcha, atau komentar ditutup), jadi halaman tidak bisa dipindai. Salin caption atau komentar video, lalu gunakan "Tempel Deskripsi / Komentar Manual".',
      );
    } else if (presets.length === 0) {
      warnings.push(
        'Tidak ada tautan preset yang dikenali di halaman ini. Jika tautan berada di balik login atau di komentar, salin teksnya lalu gunakan "Tempel Deskripsi / Komentar Manual".',
      );
    }

    res.json({
      ok: true,
      platform,
      title,
      author,
      coverUrl: coverUrl || undefined,
      rawText,
      presets,
      elapsedMs: Date.now() - startedAt,
      warning: warnings.length > 0 ? warnings.join(' ') : undefined,
    });
  } catch (error) {
    sendError(res, error);
  }
});

app.post('/api/tiktok/resolve', async (req: Request, res: ExpressResponse) => {
  const failMessage =
    'Gagal mengambil media TikTok. Pastikan video bersifat publik atau coba lagi beberapa saat lagi.';
  try {
    const target = assertSafePublicUrl(req.body?.url);
    if (!isTikTokHost(target.hostname)) {
      throw new HttpError(400, 'Tautan bukan video TikTok yang valid.');
    }

    let payload: {
      code?: number;
      msg?: string;
      data?: Record<string, unknown>;
    };
    try {
      const response = await fetchWithTimeout(
        'https://www.tikwm.com/api/',
        {
          method: 'POST',
          headers: {
            'User-Agent': BROWSER_UA,
            'Content-Type': 'application/x-www-form-urlencoded',
            Accept: 'application/json',
          },
          body: new URLSearchParams({ url: target.toString(), hd: '1' }).toString(),
        },
        10_000,
      );
      if (!response.ok) {
        res.status(422).json({ ok: false, error: failMessage });
        return;
      }
      payload = (await response.json()) as typeof payload;
    } catch {
      res.status(422).json({ ok: false, error: failMessage });
      return;
    }

    const data = payload.data;
    if (payload.code !== 0 || !data || (typeof data !== 'object' && !Array.isArray(data))) {
      res.status(422).json({ ok: false, error: failMessage });
      return;
    }
    const record = data as Record<string, unknown>;
    const authorInfo = (record.author && typeof record.author === 'object' ? record.author : {}) as Record<string, unknown>;
    const musicInfo = (record.music_info && typeof record.music_info === 'object' ? record.music_info : {}) as Record<string, unknown>;

    const hdPlayUrl = absolutizeTikWm(record.hdplay);
    const playUrl = absolutizeTikWm(record.play) || absolutizeTikWm(record.wmplay);
    if (!hdPlayUrl && !playUrl) {
      res.status(422).json({ ok: false, error: failMessage });
      return;
    }

    res.json({
      ok: true,
      id: record.id !== undefined && record.id !== null ? String(record.id) : '',
      title: cleanString(record.title, 300),
      author: cleanString(authorInfo.nickname) || cleanString(authorInfo.unique_id, 120),
      authorAvatar: absolutizeTikWm(authorInfo.avatar),
      durationSec: Number(record.duration) || 0,
      coverUrl: absolutizeTikWm(record.cover) || absolutizeTikWm(record.origin_cover),
      hdPlayUrl,
      playUrl,
      musicUrl: absolutizeTikWm(record.music),
      musicTitle: cleanString(musicInfo.title, 200),
      musicAuthor: cleanString(musicInfo.author, 160),
    });
  } catch (error) {
    sendError(res, error);
  }
});

app.get('/api/media/proxy', async (req: Request, res: ExpressResponse) => {
  try {
    const target = assertSafePublicUrl(req.query.url, true);
    const mode = req.query.mode === 'download' ? 'download' : 'stream';
    const filename = sanitizeFilename(req.query.filename, mode === 'download' ? 'editcher-media' : 'media');

    // Forward the browser's Range header so audio/video seeking works through the proxy.
    const upstreamHeaders: Record<string, string> = {
      'User-Agent': BROWSER_UA,
      Accept: '*/*',
      'Accept-Encoding': 'identity',
    };
    const range = req.headers.range;
    if (typeof range === 'string' && /^bytes=\d*-\d*$/.test(range.trim())) {
      upstreamHeaders.Range = range.trim();
    }

    let upstream: Response;
    try {
      upstream = await fetchWithTimeout(
        target.toString(),
        { headers: upstreamHeaders },
        25_000,
      );
    } catch {
      throw new HttpError(502, 'Server media tujuan tidak dapat dihubungi.');
    }

    if (!upstream.ok || !upstream.body) {
      throw new HttpError(502, `Server media menolak permintaan (HTTP ${upstream.status}).`);
    }

    const contentType = upstream.headers.get('content-type') || 'application/octet-stream';
    const contentLength = upstream.headers.get('content-length');
    const contentRange = upstream.headers.get('content-range');
    const acceptRanges = upstream.headers.get('accept-ranges');
    const isPartial = upstream.status === 206;
    res.status(isPartial ? 206 : 200);
    res.setHeader('Content-Type', contentType);
    res.setHeader('Cache-Control', 'no-store');
    if (contentLength) res.setHeader('Content-Length', contentLength);
    if (isPartial && contentRange) res.setHeader('Content-Range', contentRange);
    if (acceptRanges) res.setHeader('Accept-Ranges', acceptRanges);
    else if (isPartial) res.setHeader('Accept-Ranges', 'bytes');
    if (mode === 'download') {
      const asciiName = filename.replace(/[^\x20-\x7e]/g, '_').replace(/"/g, '');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${asciiName}"; filename*=UTF-8''${encodeURIComponent(filename)}`,
      );
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${filename.replace(/"/g, '')}"`);
    }

    const stream = Readable.fromWeb(upstream.body as unknown as import('node:stream/web').ReadableStream<Uint8Array>);
    stream.on('error', () => {
      if (!res.writableEnded) res.destroy();
    });
    res.on('close', () => {
      if (!stream.destroyed) stream.destroy();
    });
    stream.pipe(res);
  } catch (error) {
    sendError(res, error);
  }
});

app.use('/api', (_req: Request, res: ExpressResponse) => {
  res.status(404).json({ ok: false, error: 'Endpoint API tidak ditemukan.' });
});

app.use((error: unknown, _req: Request, res: ExpressResponse, next: NextFunction) => {
  if (res.headersSent) {
    next(error);
    return;
  }
  const status =
    typeof error === 'object' && error !== null && 'status' in error && typeof error.status === 'number'
      ? error.status
      : 500;
  if (status === 400) {
    res.status(400).json({ ok: false, error: 'Body JSON tidak valid atau melebihi batas 2MB.' });
    return;
  }
  sendError(res, error);
});

async function start(): Promise<void> {
  if (!isProd) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true, hmr: { port: 24678 } },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir, { index: false, maxAge: '1h' }));
    app.use((req: Request, res: ExpressResponse, next: NextFunction) => {
      if (req.method !== 'GET' || req.path.startsWith('/api/')) {
        next();
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, () => {
    console.log(`Editcher berjalan di http://localhost:${PORT} (${isProd ? 'production' : 'development'})`);
  });
}

start().catch((error: unknown) => {
  console.error('Gagal menjalankan server Editcher:', error);
  process.exit(1);
});
