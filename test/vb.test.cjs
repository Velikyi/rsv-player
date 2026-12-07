const test = require('node:test');
const assert = require('node:assert/strict');
const { initial, command } = require('../src/state.cjs');

test('VB video cues the first frame, then plays, then fades out', () => {
  const state = initial();
  command(state, { action: 'special-add', kind: 'video', name: 'VB test', assetId: 'asset-1' });
  const cue = state.rundown.at(-1);
  assert.equal(cue.kind, 'video');
  assert.equal(cue.assetId, 'asset-1');

  command(state, { action: 'play', id: cue.id });
  assert.equal(state.mediaSession.mode, 'video');
  assert.equal(state.mediaSession.cued, true);
  assert.equal(state.mediaSession.playing, false);
  assert.equal(state.mediaSession.pending, true);

  command(state, { action: 'play', id: cue.id });
  assert.equal(state.mediaSession.cued, false);
  assert.equal(state.mediaSession.playing, true);
  assert.ok(state.mediaSession.startedAt > 0);

  command(state, { action: 'play', id: cue.id });
  assert.equal(state.mediaSession.mode, 'video');
  assert.equal(state.mediaSession.playing, true);
  assert.equal(state.mediaSession.fading, true);
  assert.ok(state.mediaSession.fadeStartedAt > 0);

  const fadingAt = state.mediaSession.fadeStartedAt;
  command(state, { action: 'play', id: cue.id });
  assert.equal(state.mediaSession.fading, true);
  assert.equal(state.mediaSession.fadeStartedAt, fadingAt);
});

test('video asset can be changed without affecting the cue type', () => {
  const state = initial();
  command(state, { action: 'special-add', kind: 'video', name: 'VB test' });
  const cue = state.rundown.at(-1);
  command(state, { action: 'video-save', id: cue.id, assetId: 'asset-2' });
  assert.equal(cue.kind, 'video');
  assert.equal(cue.assetId, 'asset-2');
});
