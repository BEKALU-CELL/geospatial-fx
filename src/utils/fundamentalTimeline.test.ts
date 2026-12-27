import assert from 'node:assert/strict';
import test from 'node:test';
import { normalizeGdeltArticle } from './fundamentalTimeline.ts';

test('normalizes source metadata and distinguishes GDELT first-seen time', () => {
  const item = normalizeGdeltArticle({
    title: 'Gold market report',
    url: 'https://example.com/gold',
    seendate: '20240701T120000Z',
    domain: 'example.com',
    sourcecountry: 'US',
  });

  assert.equal(item.observedAt, '2024-07-01T12:00:00.000Z');
  assert.equal(item.timestampBasis, 'gdelt-first-seen');
  assert.equal(item.source.name, 'example.com');
  assert.equal(item.source.provider, 'GDELT DOC 2.0');
  assert.deepEqual(item.market.activeSessions.map(({ id }) => id), ['london', 'new-york']);
});

test('rejects malformed or unsafe article data', () => {
  assert.throws(
    () => normalizeGdeltArticle({ title: 'News', url: 'https://example.com', seendate: 'bad' }),
    /valid UTC first-seen timestamp/
  );
  assert.throws(
    () =>
      normalizeGdeltArticle({
        title: 'News',
        url: 'javascript:alert(1)',
        seendate: '20240701T120000Z',
      }),
    /must use HTTP or HTTPS/
  );
});
