/** Node-only signing adapter. Secret material stays in worker memory, never in the dashboard or job payload. */
import { createHmac, timingSafeEqual } from 'node:crypto';
import { BrowserResult, type BrowserResult as Result } from '../../src/lib/integrations/browserOperations';
export function signResult(result: Result, key: Uint8Array) {
  if (key.byteLength < 32) throw new Error('Signing key must be at least 32 bytes');
  return createHmac('sha256', key).update(JSON.stringify(BrowserResult.parse(result))).digest('hex');
}
export function verifyResult(result: Result, signature: string, key: Uint8Array) {
  if (!/^[a-f0-9]{64}$/.test(signature)) return false;
  const expected = Buffer.from(signResult(result, key), 'hex');
  return timingSafeEqual(expected, Buffer.from(signature, 'hex'));
}