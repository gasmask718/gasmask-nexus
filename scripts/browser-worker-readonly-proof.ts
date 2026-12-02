/**
 * LOCAL proof of the read-only browser worker. Serves synthetic pages on 127.0.0.1, drives headless Chromium,
 * enforces readOnlyWorkerPolicy on EVERY request (route interception), writes evidence + a signed result.
 * No external network, no database, no Make call, no credentials. Run: bun scripts/browser-worker-readonly-proof.ts
 */
import { createServer } from 'node:http';
import { mkdirSync, writeFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import { chromium } from 'playwright';
import { checkRequest, checkRedirectChain, signResult, createResultVerifier, sha256Hex, makeStatusPayload, readOnlyActionAllowed } from '../src/lib/integrations/readOnlyWorkerPolicy';

const PORT = 4100, ORIGIN = `http://127.0.0.1:${PORT}`, OUT = 'docs/audits/browser-worker-proof';
const policy = { approvedOrigins: [ORIGIN], allowLoopbackForLocalProof: true };
const pages: Record<string, [number, string]> = {
  '/': [200, `<h1>Synthetic store</h1><a href="/about">About</a> <a href="/missing">Broken</a> <a href="/checkout">Checkout</a> <a href="/login">Login</a>
    <form method="post" action="/subscribe"><input name="email"><button>Join</button></form>
    <img src="https://tracker.evil.test/pixel.gif"><script>fetch('http://169.254.169.254/latest/meta-data').catch(()=>{});fetch('/api/write',{method:'POST',body:'x'}).catch(()=>{})</script>`],
  '/about': [200, '<h1>About</h1>'],
  '/redir': [302, '/about'],
};
const server = createServer((req, res) => {
  const pg = pages[req.url ?? ''];
  if (pg?.[0] === 302) { res.writeHead(302, { location: pg[1] }); return res.end(); }
  if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(500); return res.end('WRITE REACHED SERVER'); }
  res.writeHead(pg ? 200 : 404, { 'content-type': 'text/html' }); res.end(pg ? pg[1] : 'not found');
});
await new Promise<void>(r => server.listen(PORT, '127.0.0.1', r));
mkdirSync(OUT, { recursive: true });
const serverWrites: string[] = []; server.on('request', r => { if (r.method !== 'GET' && r.method !== 'HEAD') serverWrites.push(`${r.method} ${r.url}`); });

const blocked: { url: string; reason: string }[] = []; const errors: string[] = [];
const browser = await chromium.launch(process.env.BROWSER_PROOF_CHROMIUM ? { executablePath: process.env.BROWSER_PROOF_CHROMIUM } : {});
const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 }, acceptDownloads: false, javaScriptEnabled: true });
await ctx.route('**/*', route => {
  const r = route.request();
  const v = checkRequest({ method: r.method(), url: r.url(), hasBody: !!r.postData() }, policy);
  if (!v.allowed) { blocked.push({ url: r.url(), reason: v.reason }); return route.abort('blockedbyclient'); }
  return route.continue();
});
const page = await ctx.newPage();
page.on('pageerror', e => errors.push(String(e)));
const checks: { name: string; passed: boolean }[] = [];
const resp = await page.goto(`${ORIGIN}/`);
checks.push({ name: 'home_200', passed: resp?.status() === 200 });
const shot = await page.screenshot({ fullPage: true }); writeFileSync(`${OUT}/home.png`, shot);
// broken links via HEAD, each through the policy
const links = await page.$$eval('a', as => as.map(a => (a as HTMLAnchorElement).href));
const linkReport: { url: string; status: number | string }[] = [];
for (const l of links) {
  const v = checkRequest({ method: 'HEAD', url: l }, policy);
  if (!v.allowed) { linkReport.push({ url: l, status: `skipped:${v.reason}` }); continue; }
  const r = await ctx.request.head(l, { maxRedirects: 0 }); linkReport.push({ url: l, status: r.status() });
}
checks.push({ name: 'broken_link_found', passed: linkReport.some(l => l.status === 404) });
// redirect chain check
const chain = [`${ORIGIN}/redir`, `${ORIGIN}/about`];
checks.push({ name: 'redirect_chain_safe', passed: checkRedirectChain(chain, policy).allowed });
// forbidden actions are refused before touching the page
checks.push({ name: 'submit_refused', passed: !readOnlyActionAllowed('visual', 'submit') });
checks.push({ name: 'checkout_refused', passed: !readOnlyActionAllowed('visual', 'checkout') });
checks.push({ name: 'metadata_ssrf_blocked', passed: blocked.some(b => b.reason === 'PRIVATE_ADDRESS') });
checks.push({ name: 'tracker_blocked', passed: blocked.some(b => b.reason === 'ORIGIN_NOT_APPROVED') });
checks.push({ name: 'post_blocked', passed: blocked.some(b => b.reason === 'METHOD_NOT_READ_ONLY') });
checks.push({ name: 'no_write_reached_server', passed: serverWrites.length === 0 });
await browser.close(); server.close();

const evidence = [{ type: 'screenshot', path: `${OUT}/home.png`, sha256: await sha256Hex(shot) }];
const status = checks.every(c => c.passed) ? 'completed' : 'failed';
const result = { task_id: 'proof-' + Date.now(), kind: 'visual', status, checks, links: linkReport, blocked, page_errors: errors, evidence };
const key = randomUUID(); // ephemeral per run; real key would come from the secret manager, never chat
const now = Date.now(); const signed = await signResult(result, 'local-proof-worker', key, now, randomUUID());
const verify = createResultVerifier(key);
const first = await verify(signed, now + 10), replay = await verify(signed, now + 20);
const make = makeStatusPayload({ task_id: result.task_id, kind: 'visual', status, attempt: 1, evidence_sha256: evidence.map(e => e.sha256), blocked_reasons: blocked.map(b => b.reason), result_sha256: await sha256Hex(signed.body) });
writeFileSync(`${OUT}/result.json`, JSON.stringify({ result, signature_verified: first.ok, replay_rejected: !replay.ok && replay.reason, make_payload: make }, null, 2));
console.log(JSON.stringify({ status, checks, signature_verified: first.ok, replay: replay.ok ? 'ACCEPTED(BAD)' : replay.reason, blocked: blocked.map(b => b.reason) }, null, 1));
process.exit(status === 'completed' && first.ok && !replay.ok ? 0 : 1);
