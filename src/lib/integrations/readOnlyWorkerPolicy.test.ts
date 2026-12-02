import { describe, it, expect } from 'vitest';
import { checkRequest, checkRedirectChain, isPrivateHost, readOnlyActionAllowed, signResult, createResultVerifier, makeStatusPayload } from './readOnlyWorkerPolicy';

const p = { approvedOrigins: ['https://shop.example.com'] };
const get = (url: string, extra = {}) => checkRequest({ method: 'GET', url, ...extra }, p);

describe('read-only request policy', () => {
  it('allows GET/HEAD on approved public origin', () => {
    expect(get('https://shop.example.com/products/a')).toEqual({ allowed: true });
    expect(checkRequest({ method: 'HEAD', url: 'https://shop.example.com/' }, p).allowed).toBe(true);
  });
  it('blocks writes and bodies', () => {
    for (const m of ['POST', 'PUT', 'PATCH', 'DELETE']) expect(checkRequest({ method: m, url: 'https://shop.example.com/' }, p)).toEqual({ allowed: false, reason: 'METHOD_NOT_READ_ONLY' });
    expect(get('https://shop.example.com/', { hasBody: true })).toEqual({ allowed: false, reason: 'BODY_NOT_ALLOWED' });
  });
  it('blocks auth, checkout, sensitive downloads and token queries', () => {
    expect(get('https://shop.example.com/account/login')).toMatchObject({ reason: 'AUTH_PATH' });
    expect(get('https://shop.example.com/checkout')).toMatchObject({ reason: 'CHECKOUT_PATH' });
    expect(get('https://shop.example.com/cart')).toMatchObject({ reason: 'CHECKOUT_PATH' });
    expect(get('https://shop.example.com/export/customers.csv')).toMatchObject({ reason: 'SENSITIVE_DOWNLOAD' });
    expect(get('https://shop.example.com/p?token=abc')).toMatchObject({ reason: 'SENSITIVE_QUERY' });
  });
  it('blocks credentials and cross-origin', () => {
    expect(get('https://u:p@shop.example.com/')).toMatchObject({ reason: 'CREDENTIALS_IN_URL' });
    expect(get('https://shop.example.com/', { headers: { Cookie: 'x' } })).toMatchObject({ reason: 'CREDENTIAL_HEADER' });
    expect(get('https://tracker.evil.test/pixel')).toMatchObject({ reason: 'ORIGIN_NOT_APPROVED' });
    expect(get('http://shop.example.com/')).toMatchObject({ reason: 'UNSAFE_SCHEME' });
    expect(get('file:///etc/passwd')).toMatchObject({ reason: 'UNSAFE_SCHEME' });
  });
  it('blocks private addresses / SSRF', () => {
    for (const h of ['127.0.0.1', '10.0.0.5', '172.16.1.1', '192.168.1.1', '169.254.169.254', '100.64.0.1', '[::1]', '2130706433', '0x7f000001', 'metadata.google.internal', 'localhost'])
      expect(isPrivateHost(h), h).toBe(true);
    expect(isPrivateHost('shop.example.com')).toBe(false);
    expect(get('http://169.254.169.254/latest/meta-data')).toMatchObject({ reason: 'PRIVATE_ADDRESS' });
  });
  it('loopback only when explicitly enabled for the local proof', () => {
    const lp = { approvedOrigins: ['http://127.0.0.1:4100'], allowLoopbackForLocalProof: true };
    expect(checkRequest({ method: 'GET', url: 'http://127.0.0.1:4100/' }, lp).allowed).toBe(true);
    expect(checkRequest({ method: 'GET', url: 'http://127.0.0.1:4100/' }, { approvedOrigins: lp.approvedOrigins }).allowed).toBe(false);
  });
  it('redirects: every hop checked, length capped', () => {
    expect(checkRedirectChain(['https://shop.example.com/a', 'https://shop.example.com/b'], p).allowed).toBe(true);
    expect(checkRedirectChain(['https://shop.example.com/a', 'http://10.0.0.1/'], p)).toMatchObject({ reason: 'UNSAFE_REDIRECT' });
    expect(checkRedirectChain(Array(6).fill('https://shop.example.com/a'), p)).toMatchObject({ reason: 'TOO_MANY_REDIRECTS' });
  });
  it('read-only kinds cannot fill, submit, login, download or checkout; transaction kinds not handled here', () => {
    expect(readOnlyActionAllowed('visual', 'screenshot')).toBe(true);
    for (const a of ['fill', 'submit', 'login', 'download', 'checkout', 'external_write', 'click_link'] as const) expect(readOnlyActionAllowed('visual', a)).toBe(false);
    expect(readOnlyActionAllowed('journey', 'navigate')).toBe(false);
    expect(readOnlyActionAllowed('shopify', 'navigate')).toBe(false);
  });
});

describe('signed result + replay protection', () => {
  const key = 'local-test-key-not-a-secret';
  it('accepts once, rejects replay, tamper, stale, wrong key', async () => {
    const v = createResultVerifier(key);
    const r = await signResult({ status: 'completed' }, 'w1', key, 1_000_000, 'n1');
    expect(await v(r, 1_000_500)).toEqual({ ok: true, body: { status: 'completed' } });
    expect(await v(r, 1_000_600)).toEqual({ ok: false, reason: 'REPLAY' });
    expect(await v({ ...r, body: '{"status":"failed"}' }, 1_000_600)).toEqual({ ok: false, reason: 'BAD_SIGNATURE' });
    const old = await signResult({}, 'w1', key, 0, 'n2');
    expect(await v(old, 1_000_000)).toEqual({ ok: false, reason: 'STALE' });
    const fut = await signResult({}, 'w1', key, 2_000_000, 'n3');
    expect(await v(fut, 1_000_000)).toEqual({ ok: false, reason: 'FUTURE' });
    const other = await signResult({}, 'w1', 'other', 1_000_000, 'n4');
    expect(await v(other, 1_000_000)).toEqual({ ok: false, reason: 'BAD_SIGNATURE' });
  });
  it('Make payload carries status and hashes only', () => {
    const m = makeStatusPayload({ task_id: 't1', kind: 'visual', status: 'completed', attempt: 1, evidence_sha256: ['ab'], blocked_reasons: ['PRIVATE_ADDRESS', 'PRIVATE_ADDRESS'], result_sha256: 'cd' });
    expect(Object.keys(m).sort()).toEqual(['blocked_reason_codes', 'event', 'evidence_sha256', 'idempotency_key', 'result_sha256', 'status', 'task_id']);
    expect(m.blocked_reason_codes).toEqual(['PRIVATE_ADDRESS']);
    expect(JSON.stringify(m)).not.toMatch(/https?:/);
  });
});
