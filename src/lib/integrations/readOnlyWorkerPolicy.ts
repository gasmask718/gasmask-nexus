/**
 * Least-privilege policy for READ-ONLY browser workers (visual, uptime, broken links, evidence, safe research).
 * Transaction jobs (journey submit, Shopify, checkout) are NOT governed here: they still require verified
 * isolated staging + owner approval via actionAllowed()/activationBlockers(). Offline only, no network.
 */
export const READ_ONLY_KINDS = ['visual', 'uptime', 'errors', 'evidence', 'regression', 'research'] as const;
export const TRANSACTION_KINDS = ['journey', 'shopify', 'supplier'] as const;
export type ReadOnlyKind = typeof READ_ONLY_KINDS[number];

export type ReadOnlyPolicy = { approvedOrigins: readonly string[]; allowLoopbackForLocalProof?: boolean; maxRedirects?: number };
export type RequestCheck = { method: string; url: string; resourceType?: string; isNavigation?: boolean; headers?: Record<string, string>; hasBody?: boolean };
export type Verdict = { allowed: true } | { allowed: false; reason: BlockReason };
export type BlockReason = 'METHOD_NOT_READ_ONLY' | 'BODY_NOT_ALLOWED' | 'CREDENTIALS_IN_URL' | 'CREDENTIAL_HEADER' | 'PRIVATE_ADDRESS'
  | 'ORIGIN_NOT_APPROVED' | 'UNSAFE_SCHEME' | 'AUTH_PATH' | 'CHECKOUT_PATH' | 'SENSITIVE_DOWNLOAD' | 'TOO_MANY_REDIRECTS' | 'UNSAFE_REDIRECT' | 'SENSITIVE_QUERY';

const AUTH_RE = /\/(login|signin|sign-in|signup|sign-up|auth|oauth|account|password|logout|session)(\/|$)/i;
const CHECKOUT_RE = /\/(checkout|cart|pay|payment|billing|order|orders|subscribe|donate)(\/|$)/i;
const DOWNLOAD_RE = /\.(csv|xlsx?|pdf|zip|sql|json|bak|env|pem|key|docx?)$/i;
const SENSITIVE_Q = /(token|key|secret|password|session|auth|sig|signature|code)=/i;
const CRED_HEADERS = ['authorization', 'cookie', 'proxy-authorization', 'x-api-key'];

/** Literal private / loopback / link-local / metadata hosts. DNS rebinding must also be checked at connect time by the host. */
export function isPrivateHost(host: string): boolean {
  const h = host.replace(/^\[|\]$/g, '').toLowerCase();
  if (h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal') return true;
  const v4 = h.match(/^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/);
  if (v4) {
    const [a, b] = [Number(v4[1]), Number(v4[2])];
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224;
  }
  if (/^\d+$/.test(h) || /^0x/i.test(h)) return true; // decimal/hex encoded IPv4 tricks
  if (h.includes(':')) return h === '::' || h === '::1' || h.startsWith('fc') || h.startsWith('fd') || h.startsWith('fe80') || h.startsWith('::ffff:');
  return false;
}

export function checkRequest(r: RequestCheck, p: ReadOnlyPolicy): Verdict {
  const m = r.method.toUpperCase();
  if (m !== 'GET' && m !== 'HEAD') return { allowed: false, reason: 'METHOD_NOT_READ_ONLY' };
  if (r.hasBody) return { allowed: false, reason: 'BODY_NOT_ALLOWED' };
  let u: URL; try { u = new URL(r.url); } catch { return { allowed: false, reason: 'UNSAFE_SCHEME' }; }
  if (u.protocol === 'data:' || u.protocol === 'blob:') return { allowed: true }; // inline, no network
  if (u.protocol !== 'https:' && u.protocol !== 'http:') return { allowed: false, reason: 'UNSAFE_SCHEME' };
  if (u.username || u.password) return { allowed: false, reason: 'CREDENTIALS_IN_URL' };
  if (Object.keys(r.headers ?? {}).some(k => CRED_HEADERS.includes(k.toLowerCase()))) return { allowed: false, reason: 'CREDENTIAL_HEADER' };
  const loopbackProof = p.allowLoopbackForLocalProof && ['127.0.0.1', 'localhost'].includes(u.hostname);
  if (!loopbackProof && isPrivateHost(u.hostname)) return { allowed: false, reason: 'PRIVATE_ADDRESS' };
  if (u.protocol === 'http:' && !loopbackProof) return { allowed: false, reason: 'UNSAFE_SCHEME' };
  if (!p.approvedOrigins.includes(u.origin)) return { allowed: false, reason: 'ORIGIN_NOT_APPROVED' };
  if (AUTH_RE.test(u.pathname)) return { allowed: false, reason: 'AUTH_PATH' };
  if (CHECKOUT_RE.test(u.pathname)) return { allowed: false, reason: 'CHECKOUT_PATH' };
  if (DOWNLOAD_RE.test(u.pathname)) return { allowed: false, reason: 'SENSITIVE_DOWNLOAD' };
  if (SENSITIVE_Q.test(u.search)) return { allowed: false, reason: 'SENSITIVE_QUERY' };
  return { allowed: true };
}

/** Each hop must independently pass; chains longer than maxRedirects (default 3) are refused. */
export function checkRedirectChain(chain: readonly string[], p: ReadOnlyPolicy): Verdict {
  if (chain.length - 1 > (p.maxRedirects ?? 3)) return { allowed: false, reason: 'TOO_MANY_REDIRECTS' };
  for (const url of chain) { const v = checkRequest({ method: 'GET', url }, p); if (!v.allowed) return { allowed: false, reason: 'UNSAFE_REDIRECT' }; }
  return { allowed: true };
}

/** Read-only workers may never submit, type, authenticate or download; transaction kinds are routed elsewhere. */
export type WorkerAction = 'navigate' | 'screenshot' | 'inspect' | 'check_links' | 'click_link' | 'fill' | 'submit' | 'login' | 'download' | 'checkout' | 'external_write';
export function readOnlyActionAllowed(kind: string, action: WorkerAction): boolean {
  if (!(READ_ONLY_KINDS as readonly string[]).includes(kind)) return false;
  return ['navigate', 'screenshot', 'inspect', 'check_links'].includes(action);
}

// ---------- Signed result contract + replay protection (WebCrypto HMAC-SHA256) ----------
export type SignedResult = { body: string; worker_id: string; nonce: string; issued_at: number; signature: string };
const enc = new TextEncoder();
const hex = (b: ArrayBuffer) => [...new Uint8Array(b)].map(x => x.toString(16).padStart(2, '0')).join('');
async function hmac(key: string, msg: string) {
  const k = await crypto.subtle.importKey('raw', enc.encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return hex(await crypto.subtle.sign('HMAC', k, enc.encode(msg)));
}
export async function sha256Hex(s: string | Uint8Array) { return hex(await crypto.subtle.digest('SHA-256', (typeof s === 'string' ? enc.encode(s) : new Uint8Array(s)) as Uint8Array<ArrayBuffer>)); }
const canon = (r: Omit<SignedResult, 'signature'>) => `v1\n${r.worker_id}\n${r.nonce}\n${r.issued_at}\n${r.body}`;

export async function signResult(body: unknown, workerId: string, key: string, now: number, nonce: string): Promise<SignedResult> {
  const r = { body: JSON.stringify(body), worker_id: workerId, nonce, issued_at: now };
  return { ...r, signature: await hmac(key, canon(r)) };
}
function safeEq(a: string, b: string) { if (a.length !== b.length) return false; let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i); return d === 0; }

/** Verifier keeps seen nonces for the acceptance window; stale, future, replayed or tampered results are rejected. */
export function createResultVerifier(key: string, windowMs = 5 * 60_000) {
  const seen = new Map<string, number>();
  return async (r: SignedResult, now: number): Promise<{ ok: true; body: unknown } | { ok: false; reason: 'BAD_SIGNATURE' | 'STALE' | 'FUTURE' | 'REPLAY' }> => {
    for (const [n, t] of seen) if (now - t > windowMs) seen.delete(n);
    if (!safeEq(await hmac(key, canon(r)), r.signature)) return { ok: false, reason: 'BAD_SIGNATURE' };
    if (now - r.issued_at > windowMs) return { ok: false, reason: 'STALE' };
    if (r.issued_at - now > 30_000) return { ok: false, reason: 'FUTURE' };
    const id = `${r.worker_id}:${r.nonce}`;
    if (seen.has(id)) return { ok: false, reason: 'REPLAY' };
    seen.set(id, r.issued_at);
    return { ok: true, body: JSON.parse(r.body) };
  };
}

/** Make.com: status + hashes only. No URLs, page text, screenshots, credentials or personal data. */
export function makeStatusPayload(x: { task_id: string; kind: string; status: string; attempt: number; evidence_sha256: string[]; blocked_reasons: string[]; result_sha256: string }) {
  return { event: `browser.${x.kind}.status`, idempotency_key: `${x.task_id}:${x.status}:${x.attempt}`, task_id: x.task_id, status: x.status,
    evidence_sha256: x.evidence_sha256, blocked_reason_codes: [...new Set(x.blocked_reasons)].sort(), result_sha256: x.result_sha256 };
}
