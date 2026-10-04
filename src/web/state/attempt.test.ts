import { describe, expect, it } from 'vitest';
import { NO_RECORDS, type ScoreState, elapsed, formatTime, scoreStep } from './attempt';

const empty: ScoreState = { attempt: null, records: NO_RECORDS };

function run(s: ScoreState, events: [Parameters<typeof scoreStep>[1], number][]) {
  let cur: ReturnType<typeof scoreStep> = s;
  for (const [e, t] of events) cur = scoreStep(cur, e, t);
  return cur;
}

describe('scoreStep', () => {
  it('ignores turns without an attempt', () => {
    expect(scoreStep(empty, { kind: 'moves', delta: 1, solved: false }, 5)).toEqual(empty);
    expect(scoreStep(empty, { kind: 'moves', delta: 1, solved: true }, 5).result).toBeUndefined();
  });

  it('starts on an unsolved set, not on a reset to solved', () => {
    expect(scoreStep(empty, { kind: 'set', solved: false }, 1).attempt).toEqual({ startedAt: null, moves: 0, helped: false });
    const started = scoreStep(empty, { kind: 'set', solved: false }, 1);
    expect(scoreStep(started, { kind: 'set', solved: true }, 2).attempt).toBeNull();
  });

  it('starts the clock at the first turn and counts net moves', () => {
    const s = run(empty, [
      [{ kind: 'set', solved: false }, 1000],
      [{ kind: 'moves', delta: 3, solved: false }, 5000],
      [{ kind: 'moves', delta: -1, solved: false }, 6000],
      [{ kind: 'moves', delta: 1, solved: false }, 7000],
    ]);
    expect(s.attempt).toEqual({ startedAt: 5000, moves: 3, helped: false });
    expect(elapsed(s.attempt, 9000)).toBe(4000);
  });

  it('never counts below zero', () => {
    const s = run(empty, [
      [{ kind: 'set', solved: false }, 0],
      [{ kind: 'moves', delta: -4, solved: false }, 1],
    ]);
    expect(s.attempt?.moves).toBe(0);
  });

  it('finishes on solve and sets the first records', () => {
    const s = run(empty, [
      [{ kind: 'set', solved: false }, 0],
      [{ kind: 'moves', delta: 1, solved: false }, 1000],
      [{ kind: 'moves', delta: 99, solved: true }, 61000],
    ]);
    expect(s.attempt).toBeNull();
    expect(s.result).toEqual({ moves: 100, ms: 60000, helped: false, newFewest: true, newFastest: true });
    expect(s.records).toEqual({ fewestMoves: 100, fastestMs: 60000 });
  });

  it('only beats records that are better', () => {
    const base: ScoreState = { attempt: null, records: { fewestMoves: 80, fastestMs: 90000 } };
    const s = run(base, [
      [{ kind: 'set', solved: false }, 0],
      [{ kind: 'moves', delta: 1, solved: false }, 0],
      [{ kind: 'moves', delta: 99, solved: true }, 30000],
    ]);
    expect(s.result).toMatchObject({ newFewest: false, newFastest: true });
    expect(s.records).toEqual({ fewestMoves: 80, fastestMs: 30000 });
  });

  it('an attempt with help is finished but never a record', () => {
    const s = run(empty, [
      [{ kind: 'set', solved: false }, 0],
      [{ kind: 'moves', delta: 5, solved: false }, 100],
      [{ kind: 'help', delta: 0, solved: false }, 200],
      [{ kind: 'help', delta: 7, solved: true }, 900],
    ]);
    expect(s.result).toEqual({ moves: 12, ms: 800, helped: true, newFewest: false, newFastest: false });
    expect(s.records).toEqual(NO_RECORDS);
  });
});

describe('formatTime', () => {
  it('formats minutes and hours', () => {
    expect(formatTime(0)).toBe('0:00');
    expect(formatTime(222_000)).toBe('3:42');
    expect(formatTime(3_729_000)).toBe('1:02:09');
  });
});
