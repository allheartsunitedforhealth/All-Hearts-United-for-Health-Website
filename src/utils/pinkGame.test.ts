import test from 'node:test';
import assert from 'node:assert/strict';
import { pickFallingItemKind, resolveBasketCatch } from './pinkGame';

test('pickFallingItemKind maps random rolls to hearts, boosts, and clouds', () => {
  assert.equal(pickFallingItemKind(0.1), 'pink_heart');
  assert.equal(pickFallingItemKind(0.65), 'double_heart');
  assert.equal(pickFallingItemKind(0.82), 'berry_sparkle');
  assert.equal(pickFallingItemKind(0.95), 'grumpy_cloud');
});

test('resolveBasketCatch awards points, streaks, and cozy mode protection', () => {
  const heartCatch = resolveBasketCatch({
    kind: 'pink_heart',
    currentScore: 0,
    currentStreak: 0,
    bestStreak: 0,
    mode: 'sweet_rush',
  });
  assert.equal(heartCatch.nextScore, 1);
  assert.equal(heartCatch.nextStreak, 1);

  const doubleCombo = resolveBasketCatch({
    kind: 'double_heart',
    currentScore: 10,
    currentStreak: 4,
    bestStreak: 4,
    mode: 'sweet_rush',
  });
  assert.equal(doubleCombo.scoreDelta, 4);
  assert.equal(doubleCombo.nextScore, 14);
  assert.equal(doubleCombo.nextStreak, 5);
  assert.equal(doubleCombo.nextBestStreak, 5);

  const berryCatch = resolveBasketCatch({
    kind: 'berry_sparkle',
    currentScore: 5,
    currentStreak: 1,
    bestStreak: 3,
    mode: 'cozy_endless',
  });
  assert.equal(berryCatch.slowMotionMs, 4500);
  assert.equal(berryCatch.nextScore, 7);

  const cozyCloud = resolveBasketCatch({
    kind: 'grumpy_cloud',
    currentScore: 8,
    currentStreak: 4,
    bestStreak: 4,
    mode: 'cozy_endless',
  });
  assert.equal(cozyCloud.nextScore, 8);
  assert.equal(cozyCloud.nextStreak, 0);

  const rushCloud = resolveBasketCatch({
    kind: 'grumpy_cloud',
    currentScore: 8,
    currentStreak: 4,
    bestStreak: 4,
    mode: 'sweet_rush',
  });
  assert.equal(rushCloud.nextScore, 6);
  assert.equal(rushCloud.nextStreak, 0);
});
