import assert from 'node:assert/strict';
import test from 'node:test';
import { getFxMarketContext } from './fxSessions.ts';

test('marks overlapping London and New York sessions with their local times', () => {
  const context = getFxMarketContext(new Date('2024-07-01T12:00:00.000Z'));

  assert.equal(context.status, 'open');
  assert.deepEqual(
    context.activeSessions.map(({ id }) => id),
    ['london', 'new-york']
  );
  assert.deepEqual(
    context.activeSessions.map(({ localTime }) => localTime),
    ['13:00', '08:00']
  );
});

test('follows daylight-saving changes in the market local timezones', () => {
  const winter = getFxMarketContext(new Date('2024-01-15T13:00:00.000Z'));
  const summer = getFxMarketContext(new Date('2024-07-15T12:00:00.000Z'));

  assert.equal(winter.activeSessions.find(({ id }) => id === 'new-york')?.localTime, '08:00');
  assert.equal(summer.activeSessions.find(({ id }) => id === 'new-york')?.localTime, '08:00');
  assert.equal(winter.activeSessions.find(({ id }) => id === 'london')?.localTime, '13:00');
  assert.equal(summer.activeSessions.find(({ id }) => id === 'london')?.localTime, '13:00');
});

test('marks the FX market closed on weekends and at the New York Friday close', () => {
  for (const timestamp of [
    '2024-01-12T22:00:00.000Z',
    '2024-01-14T20:00:00.000Z',
    '2024-01-13T12:00:00.000Z',
  ]) {
    assert.deepEqual(getFxMarketContext(new Date(timestamp)), {
      status: 'closed',
      activeSessions: [],
    });
  }
});

test('rejects invalid timestamps instead of returning misleading session context', () => {
  assert.throws(() => getFxMarketContext(new Date('invalid')), RangeError);
});
