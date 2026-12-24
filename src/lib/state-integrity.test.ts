import { describe, expect, it } from 'vitest';
import { presetA } from './presets';
import {
  createHistory, decodeLayoutFromHash, deleteBooth, deleteObstacle, deleteOutlet,
  encodeLayoutToHash, exportLayoutToJson, hashPrefix, historyReducer, importLayoutFromJson,
  maxHashPayloadLength, moveSolid, nudgeSolid, reassignApplianceOutlet, resizeRoom,
  rotateBoothInLayout, updateSolid, validateLayout,
} from './state';
import type { Layout } from './types';

/**
 * State-integrity regressions.
 *
 * These cover the editor's own state rules rather than one rule of the audit engine:
 * an edit that changes nothing must not put a step on the undo stack, a refused edit
 * must not empty the plan, two edits in one batch must compose from the current plan,
 * and every edit the editor can make has to survive a share link and a JSON round trip.
 */

describe('state integrity', () => {
  it('an edit that changes no field leaves the undo stack alone', () => {
    const base = presetA();
    const booth = base.booths[0];
    let history = createHistory(base);

    history = historyReducer(history, { type: 'edit', update: current => updateSolid(current, { ...booth }) });

    expect(history.past).toHaveLength(0);
    expect(history.present).toBe(base);

    history = historyReducer(history, {
      type: 'edit',
      update: current => updateSolid(current, { ...booth, name: 'Renamed Booth' }),
    });

    expect(history.past).toHaveLength(1);
    expect(history.present.booths.find(item => item.id === booth.id)?.name).toBe('Renamed Booth');
  });

  it('an edit that returns no layout keeps the current plan', () => {
    const base = presetA();
    let history = createHistory(base);

    history = historyReducer(history, { type: 'edit', update: () => null as unknown as Layout });

    expect(history.present).toBe(base);
    expect(history.past).toHaveLength(0);
    expect(history.future).toHaveLength(0);
  });

  it('two edits in one batch compose from the current plan', () => {
    const base = presetA();
    const bookSwap = base.booths.find(booth => booth.id === 'book-swap')!;
    let history = createHistory(base);

    history = historyReducer(history, {
      type: 'edit',
      update: current => moveSolid(current, 'book-swap', bookSwap.x + 2, bookSwap.y) ?? current,
    });
    // The second edit asks for a placement the editor refuses, so the plan must survive it.
    history = historyReducer(history, {
      type: 'edit',
      update: current => moveSolid(current, 'robotics', 5, 5) ?? current,
    });

    expect(history.present.booths.find(booth => booth.id === 'book-swap')?.x).toBe(bookSwap.x + 2);
    expect(history.past).toHaveLength(1);

    const undone = historyReducer(history, { type: 'undo' });
    expect(undone.present).toBe(base);
  });

  it('a nudge steps from the item place in the plan it is given', () => {
    const base = presetA();
    const bookSwap = base.booths.find(booth => booth.id === 'book-swap')!;

    const once = nudgeSolid(base, 'book-swap', 2, 0)!;
    expect(once.booths.find(booth => booth.id === 'book-swap')?.x).toBe(bookSwap.x + 2);

    const twice = nudgeSolid(once, 'book-swap', 2, 0)!;
    expect(twice.booths.find(booth => booth.id === 'book-swap')?.x).toBe(bookSwap.x + 4);
  });

  it('every editor edit round-trips through a share link and a JSON file', () => {
    const base = presetA();
    const bookSwap = base.booths.find(booth => booth.id === 'book-swap')!;
    const resize = resizeRoom(base, 44, 30);
    const edited: Array<[string, Layout]> = [
      ['move', moveSolid(base, 'book-swap', bookSwap.x + 2, bookSwap.y)!],
      ['rotate', rotateBoothInLayout(base, 'book-swap')!],
      ['reassign outlet', reassignApplianceOutlet(base, 'gym-kettle', 'outlet-c')],
      ['delete booth', deleteBooth(base, 'hot-tea')],
      ['delete obstacle', deleteObstacle(base, 'pillar')],
      ['delete outlet', deleteOutlet(base, 'outlet-b')],
      ['resize room', resize.ok ? resize.layout : base],
    ];

    for (const [name, layout] of edited) {
      expect(validateLayout(layout), name).not.toBeNull();
      expect(decodeLayoutFromHash(encodeLayoutToHash(layout)), name).toEqual(layout);
      expect(importLayoutFromJson(exportLayoutToJson(layout)), name).toEqual(layout);
    }
  });

  it('a share payload is canonical and the fragment limit is enforced', () => {
    const hash = encodeLayoutToHash(presetA());

    expect(hash.startsWith(hashPrefix)).toBe(true);
    expect(hash.slice(hashPrefix.length)).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeLayoutFromHash(hash)).toEqual(presetA());

    expect(decodeLayoutFromHash(hashPrefix + 'a'.repeat(maxHashPayloadLength + 1))).toBeNull();
    expect(decodeLayoutFromHash(hashPrefix + 'a'.repeat(maxHashPayloadLength))).toBeNull();
  });
});
