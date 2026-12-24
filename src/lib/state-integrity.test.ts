import { describe, expect, it } from 'vitest';
import { auditLayout, outletPoint } from './audit';
import { presetA, presetC } from './presets';
import {
  createHistory, decodeLayoutFromHash, deleteBooth, deleteObstacle, deleteOutlet,
  encodeLayoutToHash, exportLayoutToJson, hashPrefix, historyReducer, importLayoutFromJson,
  maxHashPayloadLength, moveSolid, nudgeFixture, nudgeSolid, reassignApplianceOutlet, resizeDoor, resizeRoom,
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
    const doorMove = nudgeFixture(base, 'north-exit', 1);
    const outletMove = nudgeFixture(doorMove.layout, 'outlet-b', -1);
    expect(doorMove.ok).toBe(true);
    expect(outletMove.ok).toBe(true);
    const edited: Array<[string, Layout]> = [
      ['move', moveSolid(base, 'book-swap', bookSwap.x + 2, bookSwap.y)!],
      ['move door and outlet', outletMove.layout],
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

describe('door width edits', () => {
  it('widens and narrows an entrance by one cell with the starting edge fixed', () => {
    const layout = presetC();
    const wider = resizeDoor(layout, 'main-entrance', 1);
    expect(wider.ok).toBe(true);
    expect(wider.layout.doors[0]).toEqual({ ...layout.doors[0], widthCells: 4 });
    expect(layout.doors[0].widthCells).toBe(3);
    expect(wider.layout.doors[1]).toBe(layout.doors[1]);
    const narrower = resizeDoor(wider.layout, 'main-entrance', -1);
    expect(narrower.ok).toBe(true);
    expect(narrower.layout).toEqual(layout);
  });

  it.each(['N', 'E'] as const)('keeps the final corner cell free on the %s wall', wall => {
    const layout = presetC();
    const length = wall === 'N' ? layout.room.widthCells : layout.room.heightCells;
    layout.doors[1] = { ...layout.doors[1], wall, offsetCells: length - 5 };
    const atLimit = resizeDoor(layout, 'north-exit', 1);
    expect(atLimit.ok).toBe(true);
    expect(atLimit.layout.doors[1].widthCells).toBe(4);
    const refused = resizeDoor(atLimit.layout, 'north-exit', 1);
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining('corner') });
    expect(refused.layout).toBe(atLimit.layout);
  });

  it('refuses a zero-width opening or a non-door target', () => {
    const layout = presetC();
    layout.doors[1].widthCells = 1;
    const refused = resizeDoor(layout, 'north-exit', -1);
    expect(refused).toMatchObject({ ok: false, error: expect.stringContaining('at least 0.5 m') });
    expect(refused.layout).toBe(layout);
    expect(resizeDoor(layout, 'outlet-west', 1)).toMatchObject({ ok: false, layout });
  });

  it('allows touching edges but refuses widening into another opening or an outlet', () => {
    const layout = presetC();
    layout.doors.push({ ...layout.doors[1], id: 'other-exit', offsetCells: 17 });
    const touching = resizeDoor(layout, 'north-exit', 1);
    expect(touching.ok).toBe(true);
    const overlap = resizeDoor(touching.layout, 'north-exit', 1);
    expect(overlap).toMatchObject({ ok: false, error: expect.stringContaining('overlap') });
    expect(overlap.layout).toBe(touching.layout);

    layout.outlets[0] = { ...layout.outlets[0], wall: 'N', offsetCells: 16 };
    const outlet = resizeDoor(layout, 'north-exit', 1);
    expect(outlet).toMatchObject({ ok: false, error: expect.stringContaining('outlet') });
    expect(outlet.layout).toBe(layout);
  });

  it('allows narrowing an imported opening that already contains an outlet', () => {
    const layout = presetC();
    layout.outlets[0] = { ...layout.outlets[0], wall: 'N', offsetCells: 13 };
    const imported = importLayoutFromJson(exportLayoutToJson(layout))!;
    const narrow = resizeDoor(imported, 'north-exit', -1);
    expect(narrow.ok).toBe(true);
    expect(narrow.layout.doors[1].widthCells).toBe(2);
    expect(narrow.layout.outlets).toEqual(imported.outlets);
  });

  it('raises a narrow exit finding at 1.0 m and clears it at 1.5 m', () => {
    const layout = presetC();
    expect(auditLayout(layout).issues).toHaveLength(0);
    const narrow = resizeDoor(layout, 'north-exit', -1);
    expect(narrow.ok).toBe(true);
    expect(auditLayout(narrow.layout).issues).toMatchObject([{
      ruleCode: 'EXIT_BLOCKED', title: 'Fire exit is too narrow', targetIds: ['north-exit'],
    }]);
    const restored = resizeDoor(narrow.layout, 'north-exit', 1);
    expect(restored.ok).toBe(true);
    expect(auditLayout(restored.layout).issues).toHaveLength(0);
  });

  it('undoes and redoes a width step even after a refused edit', () => {
    const layout = presetC();
    layout.doors[1].offsetCells = 26;
    const edited = historyReducer(createHistory(layout), {
      type: 'edit', update: current => resizeDoor(current, 'north-exit', -1).layout,
    });
    expect(edited.present.doors[1].widthCells).toBe(2);
    const undone = historyReducer(edited, { type: 'undo' });
    expect(undone.present).toBe(layout);
    const refused = historyReducer(undone, {
      type: 'edit', update: current => resizeDoor(current, 'north-exit', 1).layout,
    });
    expect(refused).toBe(undone);
    expect(historyReducer(refused, { type: 'redo' }).present).toBe(edited.present);
  });

  it('restores the edited width and audit through a share link and JSON', () => {
    const edited = resizeDoor(presetC(), 'north-exit', -1);
    expect(edited.ok).toBe(true);
    const shared = decodeLayoutFromHash(encodeLayoutToHash(edited.layout));
    const imported = importLayoutFromJson(exportLayoutToJson(edited.layout));
    expect(shared).toEqual(edited.layout);
    expect(imported).toEqual(edited.layout);
    expect(auditLayout(shared!).issues).toEqual(auditLayout(edited.layout).issues);
    expect(auditLayout(imported!).issues).toEqual(auditLayout(edited.layout).issues);
  });
});

describe('fixture moves', () => {
  it('moves a door one cell along its wall and lets the audit flag a blocked clear zone', () => {
    const layout = presetC();
    layout.obstacles = [{ id: 'crate', label: 'Crate', x: 16, y: 0, widthCells: 1, heightCells: 1 }];
    expect(auditLayout(layout).issues).toHaveLength(0);

    const result = nudgeFixture(layout, 'north-exit', 1);

    expect(result.ok).toBe(true);
    expect(result.layout.doors[1]).toEqual({ ...layout.doors[1], offsetCells: 14 });
    expect(result.layout.obstacles).toBe(layout.obstacles);
    expect(auditLayout(result.layout).issues).toMatchObject([{ ruleCode: 'EXIT_BLOCKED', targetIds: ['north-exit'] }]);
  });

  it('moves an outlet one cell and updates the cord path while preserving the rating and assignments', () => {
    const layout = presetC();
    layout.outlets[1].breakerAmps = 20;
    layout.booths = [
      { id: 'desk', name: 'Demo Desk', category: 'Tech/Demo', x: 0, y: 8, widthCells: 4, heightCells: 4, rotationDeg: 90 },
    ];
    layout.appliances = [
      { id: 'amp', boothId: 'desk', outletId: 'outlet-east', applianceName: 'Amp', watts: 1200 },
    ];

    const result = nudgeFixture(layout, 'outlet-east', 1);

    expect(result.ok).toBe(true);
    expect(result.layout.outlets[1]).toEqual({ ...layout.outlets[1], offsetCells: 11 });
    expect(outletPoint(result.layout.room, result.layout.outlets[1])).toEqual({ x: 30, y: 11.5 });
    expect(result.layout.appliances).toBe(layout.appliances);
    const before = auditLayout(layout);
    const after = auditLayout(result.layout);
    expect(after.outletLoads).toEqual(before.outletLoads);
    const crossing = after.issues.find(issue => issue.ruleCode === 'CORD_CROSSING');
    expect(crossing?.targetIds).toEqual(['desk', 'outlet-east', 'amp']);
    expect(crossing?.cells).not.toEqual(before.issues.find(issue => issue.ruleCode === 'CORD_CROSSING')?.cells);
  });

  it.each([1, 26])('refuses to move a door out of its wall bounds from offset %i', offset => {
    const layout = presetC();
    layout.doors[1].offsetCells = offset;

    expect(nudgeFixture(layout, 'north-exit', offset === 1 ? -1 : 1)).toMatchObject({ ok: false, layout });
  });

  it.each([0, 19])('refuses to move an outlet out of its wall bounds from offset %i', offset => {
    const layout = presetC();
    layout.outlets[0].offsetCells = offset;

    expect(nudgeFixture(layout, 'outlet-west', offset === 0 ? -1 : 1)).toMatchObject({ ok: false, layout });
  });

  it('allows touching door edges and refuses overlapping openings without changing the plan', () => {
    const layout = presetC();
    layout.doors.push({ ...layout.doors[1], id: 'another-exit', offsetCells: 17 });
    const touching = nudgeFixture(layout, 'north-exit', 1);
    expect(touching.ok).toBe(true);

    const overlap = nudgeFixture(touching.layout, 'north-exit', 1);

    expect(overlap.ok).toBe(false);
    expect(overlap.layout).toBe(touching.layout);
  });

  it('refuses coincident outlets and doorway collisions when moving either fixture', () => {
    const layout = presetC();
    const [west, east] = layout.outlets;
    layout.outlets = [{ ...west, wall: 'N', offsetCells: 12 }, { ...east, wall: 'N', offsetCells: 11 }];

    for (const [id, step] of [['outlet-east', 1], ['outlet-west', 1], ['north-exit', -1]] as const) {
      const result = nudgeFixture(layout, id, step);
      expect(result.ok).toBe(false);
      expect(result.layout).toBe(layout);
    }
    expect(layout.outlets.map(outlet => outlet.offsetCells)).toEqual([12, 11]);
    expect(layout.doors[1].offsetCells).toBe(13);
  });

  it('undoes and redoes accepted moves and keeps the redo step after a refusal', () => {
    const layout = presetC();
    layout.outlets[0].offsetCells = 0;
    const initial = createHistory(layout);
    const doorMoved = historyReducer(initial, {
      type: 'edit',
      update: current => nudgeFixture(current, 'north-exit', 1).layout,
    });
    const outletMoved = historyReducer(doorMoved, {
      type: 'edit',
      update: current => nudgeFixture(current, 'outlet-west', 1).layout,
    });
    expect(outletMoved.past).toHaveLength(2);

    const undone = historyReducer(outletMoved, { type: 'undo' });
    expect(undone.present).toBe(doorMoved.present);
    const refused = historyReducer(undone, {
      type: 'edit',
      update: current => nudgeFixture(current, 'outlet-west', -1).layout,
    });

    expect(refused).toBe(undone);
    expect(historyReducer(refused, { type: 'redo' }).present).toBe(outletMoved.present);
    expect(historyReducer(undone, { type: 'undo' }).present).toBe(layout);
  });
});
