"""Local-only Playwright journeys. No Cloud sessions, external websites, payments or provider APIs.
Run: python3 scripts/browser-operations-local.py --output /tmp/browser/browser-operations
Evidence is synthetic-fixture-only and includes SHA256, trace, screenshot, timestamps and actual assertions.
"""
import argparse
import asyncio
import hashlib
import json
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlparse
from playwright.async_api import async_playwright
from PIL import Image, ImageStat

ORIGIN = 'http://localhost:8080'
VIEWPORTS = {'desktop': {'width': 1280, 'height': 1800}, 'tablet': {'width': 768, 'height': 1024}, 'mobile': {'width': 390, 'height': 844}}

async def main(output):
    root = Path(output).resolve()
    if not str(root).startswith('/tmp/browser/'):
        raise ValueError('Evidence must stay under /tmp/browser/')
    root.mkdir(parents=True, exist_ok=True)
    results = []
    async with async_playwright() as p:
        browser = await p.chromium.launch(headless=True)
        for name, viewport in VIEWPORTS.items():
            workspace = root / name
            workspace.mkdir(exist_ok=True)
            context = await browser.new_context(viewport=viewport, service_workers='block')
            errors, blocked = [], []
            async def guard(route):
                url = urlparse(route.request.url)
                if url.scheme in ['http', 'https'] and f'{url.scheme}://{url.netloc}' == ORIGIN and route.request.method == 'GET':
                    await route.continue_()
                else:
                    blocked.append('OUTBOUND_OR_MUTATION_BLOCKED')
                    await route.abort()
            await context.route('**/*', guard)
            page = await context.new_page()
            page.on('pageerror', lambda e: errors.append(type(e).__name__))
            await context.tracing.start(screenshots=True, snapshots=True, sources=False)
            checks = []
            started = datetime.now(timezone.utc).isoformat()
            load_started = time.monotonic()
            render_ms = None
            try:
                await page.goto(ORIGIN + '/docs/patches/browser-operations/demo.html', wait_until='networkidle')
                await page.get_by_role('heading', name='Browser Operations', exact=True).wait_for()
                render_ms = round((time.monotonic() - load_started) * 1000)
                checks.append({'name': 'Dashboard rendered', 'passed': True})
                await page.get_by_role('button', name='Queue local mock').first.click()
                await page.get_by_role('button', name='Run next mock').click()
                await page.get_by_text('Mock passed', exact=True).wait_for()
                checks.append({'name': 'Queue → lease → mock result', 'passed': True})
                await page.get_by_role('button', name='Evidence for Unforgettable Times').click()
                await page.get_by_role('region', name='Evidence report').wait_for()
                checks.append({'name': 'Mock evidence clearly distinguished', 'passed': await page.get_by_text('No actual website was inspected.').is_visible()})
                overflow = await page.evaluate('document.documentElement.scrollWidth > window.innerWidth')
                checks.append({'name': 'No horizontal overflow', 'passed': not overflow})
                await page.screenshot(path=str(workspace / 'dashboard.png'))
                with Image.open(workspace / 'dashboard.png') as image:
                    stat = ImageStat.Stat(image.convert('RGB'))
                    checks.append({'name': 'Screenshot nonblank and viewport dimensions correct', 'passed': max(stat.stddev) > 5 and image.size == (viewport['width'], viewport['height'])})
                await page.get_by_role('button', name='Emergency stop').click()
                checks.append({'name': 'Emergency stop blocks new work', 'passed': await page.get_by_role('button', name='Queue local mock').first.is_disabled()})
                await page.screenshot(path=str(workspace / 'stopped.png'))
                # Synthetic booking fixture: no live booking or payments, fresh isolated page.
                await page.set_content('<!doctype html><html><head><meta name="viewport" content="width=device-width"></head><body><h1>Local booking fixture</h1><label>Guests <input type="number" aria-label="Guests" min="1" required></label><button onclick="if(document.querySelector(\'input\').value > 0) document.getElementById(\'result\').textContent=\'Draft reviewed\'">Review draft</button><p id="result" role="status"></p></body></html>')
                await page.get_by_role('spinbutton', name='Guests').fill('25')
                await page.get_by_role('button', name='Review draft').click()
                checks.append({'name': 'Isolated booking review with 25 guests', 'passed': await page.get_by_role('status').inner_text() == 'Draft reviewed'})
                await page.screenshot(path=str(workspace / 'journey.png'))
            except Exception as exc:
                errors.append(type(exc).__name__)
                checks.append({'name': 'Journey execution', 'passed': False})
                await page.screenshot(path=str(workspace / 'failure.png'))
            finally:
                await context.tracing.stop(path=str(workspace / 'trace.zip'))
                await context.close()
            checks.append({'name': 'No runtime errors', 'passed': not errors})
            (workspace / 'errors.json').write_text(json.dumps({'error_types': errors, 'blocked_requests': blocked}))
            report = {'viewport': name, 'started_at': started, 'finished_at': datetime.now(timezone.utc).isoformat(), 'synthetic_only': True, 'local_render_ms': render_ms, 'checks': checks}
            (workspace / 'report.json').write_text(json.dumps(report, indent=2))
            evidence = [{'path': f'{name}/{file.name}', 'sha256': hashlib.sha256(file.read_bytes()).hexdigest(), 'bytes': file.stat().st_size} for file in sorted(workspace.iterdir()) if file.is_file()]
            results.append({**report, 'evidence': evidence})
        await browser.close()
    (root / 'manifest.json').write_text(json.dumps(results, indent=2))
    for r in results:
        print(r['viewport'], sum(c['passed'] for c in r['checks']), '/', len(r['checks']), 'checks passed')
    if not all(c['passed'] for r in results for c in r['checks']):
        raise SystemExit(1)

if __name__ == '__main__':
    parser = argparse.ArgumentParser()
    parser.add_argument('--output', default='/tmp/browser/browser-operations')
    asyncio.run(main(parser.parse_args().output))