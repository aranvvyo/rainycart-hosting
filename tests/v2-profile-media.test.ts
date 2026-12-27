import test from 'node:test';
import assert from 'node:assert/strict';
import { detectImageMime, isTierDisabledForProduct, productDisabledTiers, sanitizeTimezone, validateImageBytes } from '../src/lib/media';

test('detects allowed image formats from magic bytes only', () => {
  assert.equal(detectImageMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0])), 'image/jpeg');
  assert.equal(detectImageMime(new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])), 'image/png');
  assert.equal(detectImageMime(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50])), 'image/webp');
  assert.equal(detectImageMime(new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"></svg>')), null);
  assert.equal(detectImageMime(new TextEncoder().encode('GIF89a')), null);
});

test('rejects empty, oversized and non-image payloads', () => {
  assert.equal(validateImageBytes(new Uint8Array()).ok, false);
  const big = new Uint8Array(10);
  big.set([0xff, 0xd8, 0xff]);
  assert.equal(validateImageBytes(big, 5).ok, false);
  assert.equal(validateImageBytes(new TextEncoder().encode('not-an-image')).ok, false);
  const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  assert.deepEqual(validateImageBytes(png), { ok: true, mime: 'image/png' });
});

test('timezone validation accepts real zones and falls back to UTC', () => {
  assert.equal(sanitizeTimezone('Asia/Kolkata'), 'Asia/Kolkata');
  assert.equal(sanitizeTimezone('UTC'), 'UTC');
  assert.equal(sanitizeTimezone('Mars/Olympus'), 'UTC');
  assert.equal(sanitizeTimezone(''), 'UTC');
  assert.equal(sanitizeTimezone('../../etc/passwd'), 'UTC');
});

test('per-product tier disable list is sanitised and checked', () => {
  assert.deepEqual(productDisabledTiers(['pro', 42, '', 'enterprise']), ['pro', 'enterprise']);
  assert.deepEqual(productDisabledTiers(null), []);
  assert.equal(isTierDisabledForProduct(['pro'], 'pro'), true);
  assert.equal(isTierDisabledForProduct(['pro'], 'basic'), false);
  assert.equal(isTierDisabledForProduct(['pro'], null), false);
});
