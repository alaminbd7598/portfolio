import type { IncomingMessage, ServerResponse } from 'node:http';
import { refreshKeys } from './keys.js';

/**
 * The parts of Vercel's Node request/response helpers the handlers use. Vercel provides them on its
 * platform; server/index.mjs adds the same ones on our own Node server. Declared here instead of
 * importing @vercel/node, whose dependency tree pulled outdated packages (undici 5, busboy) into installs.
 */
export type Req = IncomingMessage & {
  query: Record<string, string | string[] | undefined>;
  body?: unknown;
};
export type Res = ServerResponse & {
  status(code: number): Res;
  send(body: unknown): Res;
  json(body: unknown): Res;
  redirect(statusOrUrl: number | string, url?: string): Res;
};

export const json = (res: Res, status: number, body: unknown, headers: Record<string, string> = {}) => {
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Cache-Control', 'no-store');
  for (const [k, v] of Object.entries(headers)) res.setHeader(k, v);
  res.send(JSON.stringify(body));
};

/** Parsed JSON body. `maxBytes` caps a streamed body (Vercel parses bodies itself, up to 4.5 MB). */
export const readBody = async (req: Req, maxBytes = 1_500_000): Promise<any> => {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string' && req.body) {
    try { return JSON.parse(req.body); } catch { return {}; }
  }
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req as any) {
    const b = Buffer.isBuffer(c) ? c : Buffer.from(c);
    size += b.length;
    if (size > maxBytes) throw new HttpError(413, 'Payload too large');
    chunks.push(b);
  }
  const raw = Buffer.concat(chunks).toString('utf8');
  let parsed: any = {};
  if (raw) { try { parsed = JSON.parse(raw); } catch { throw new HttpError(400, 'Invalid JSON'); } }
  // Kept on the request (as on Vercel), so a second read (the audit log) gets the same body
  if (parsed && typeof parsed === 'object') req.body = parsed;
  return parsed;
};

export class HttpError extends Error {
  status: number;
  code: string;
  constructor(status: number, message: string, code = '') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const getCookie = (req: Req, name: string): string => {
  const header = req.headers.cookie || '';
  for (const part of header.split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k !== name) continue;
    // A malformed value (a stray "%") must read as "no cookie", not crash the request.
    try { return decodeURIComponent(v.join('=')); } catch { return ''; }
  }
  return '';
};

/**
 * In-memory rate limit for public endpoints (per warm server instance). Each address gets `max` calls per window,
 * and all addresses together get `globalMax`: the address comes from X-Forwarded-For, which a client can fake on
 * some hosts, so the overall cap is what really bounds a flood. Old addresses are pruned, so memory stays small.
 */
export const makeThrottle = (o: { max: number; windowMs: number; globalMax: number; message?: string }) => {
  const hits = new Map<string, number[]>();
  let all: number[] = [];
  return (ip: string, max = o.max) => {
    const now = Date.now();
    const fresh = (arr: number[]) => arr.filter(t => now - t < o.windowMs);
    all = fresh(all);
    const arr = fresh(hits.get(ip) || []);
    if (arr.length >= max || all.length >= o.globalMax) throw new HttpError(429, o.message || 'Too many requests. Please try again later.', 'rate_limited');
    arr.push(now); all.push(now); hits.set(ip, arr);
    if (hits.size > 2000) for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] >= o.windowMs) hits.delete(k);
    if (hits.size > 5000) hits.clear(); // still too many distinct addresses: start over rather than grow
  };
};

export const clientIp = (req: Req): string => {
  const fwd = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || (req.socket && req.socket.remoteAddress) || 'unknown';
};

/**
 * The site's public address, used in emails, the Google sign-in redirect and SEO pages.
 * SITE_URL (e.g. https://portfolio.alamin.us) wins when set: outside Vercel the Host header comes
 * from the visitor and could otherwise put someone else's domain into links we send out.
 */
export const origin = (req: Req): string => {
  const fixed = String(process.env.SITE_URL || '').trim().replace(/\/+$/, '');
  if (/^https?:\/\/[^/\s]+$/i.test(fixed)) return fixed;
  const proto = String(req.headers['x-forwarded-proto'] || 'https').split(',')[0].trim() === 'http' ? 'http' : 'https';
  return `${proto}://${hostHeader(req)}`;
};

/**
 * The address the visitor asked for. Only the Host header: X-Forwarded-Host can be sent by anyone on our own Node
 * server, and would put their domain into the links we email (Vercel and Hostinger both pass the real Host).
 */
export const hostHeader = (req: Req): string => String(req.headers.host || '').trim().toLowerCase().replace(/[^a-z0-9.:\[\]-]/g, '');

export const handle = (fn: (req: Req, res: Res) => Promise<void>) => async (req: Req, res: Res) => {
  try {
    // API keys entered in the dashboard (api/_lib/keys.ts): a fresh copy at most every 30 s, never fails a request.
    await refreshKeys();
    await fn(req, res);
  } catch (e: any) {
    if (e instanceof HttpError) return json(res, e.status, { error: e.message, code: e.code });
    console.error('API error', e?.stack || e);
    return json(res, 500, { error: 'Server error' });
  }
};
