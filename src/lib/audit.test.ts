import { describe, expect, it } from 'vitest';
import { auditLayout, canPlace, cellKey, loadBand, rectsOverlap } from './audit';
import { presetA, presetB, presetC } from './presets';
import type { AuditIssue, Layout } from './types';

function aisle(gap: number): Layout {
  return {
    ...presetC(),
    room: { ...presetC().room, widthCells: 12, heightCells: 14 },
    doors: [{ id: 'entrance', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 3 }],
    outlets: [],
    obstacles: [
      { id: 'left', label: 'Left Wall', x: 0, y: 5, widthCells: 5, heightCells: 2 },
      { id: 'right', label: 'Right Wall', x: 5 + gap, y: 5, widthCells: 7 - gap, heightCells: 2 },
    ],
    booths: [
      { id: 'desk', name: 'Upper Desk', category: 'Info', x: 4, y: 0, widthCells: 3, heightCells: 2, rotationDeg: 0 },
    ],
  };
}

function issuesFor(layout: Layout, ruleCode: AuditIssue['ruleCode']): AuditIssue[] {
  return auditLayout(layout).issues.filter(issue => issue.ruleCode === ruleCode);
}

describe('wheelchair access and exits', () => {
  it('TC-01 reaches a booth through a 3-cell aisle', () => {
    const result = auditLayout(aisle(3));
    expect(result.issues).toEqual([]);
    expect(result.reachableCells.has(cellKey(5, 2))).toBe(true);
    expect(result.reachableCells.has(cellKey(6, 2))).toBe(true);
    expect(result.reachableCells.has(cellKey(4, 5))).toBe(false);
  });

  it('TC-02 cannot reach a booth through a 2-cell choke', () => {
    const result = auditLayout(aisle(2));
    expect(result.reachableCells.has(cellKey(5, 2))).toBe(false);
    expect(result.issues.map(issue => issue.ruleCode)).toEqual(['UNREACHABLE_BOOTH', 'PINCH_POINT']);
    expect(result.issues[0].targetIds).toEqual(['desk']);
  });

  it('reaches a single-cell front and handles a front facing the wall', () => {
    const layout = aisle(3);
    layout.booths[0] = { ...layout.booths[0], widthCells: 1 };
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
    layout.booths[0].rotationDeg = 180;
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(1);
  });

  it('TC-04 flags an occupied fire-exit zone and clears it after moving the solid', () => {
    const layout = presetC();
    layout.obstacles.push({ id: 'crate', label: 'Crate', x: 13, y: 1, widthCells: 1, heightCells: 1 });
    expect(issuesFor(layout, 'EXIT_BLOCKED').map(issue => issue.targetIds)).toEqual([['north-exit']]);
    layout.obstacles[0].x = 9;
    expect(issuesFor(layout, 'EXIT_BLOCKED')).toHaveLength(0);
  });

  it('flags an empty exit zone when it is disconnected from the entry', () => {
    const layout = presetC();
    layout.obstacles.push({ id: 'divider', label: 'Divider', x: 0, y: 7, widthCells: 30, heightCells: 1 });
    expect(issuesFor(layout, 'EXIT_BLOCKED')).toHaveLength(1);
  });
});

describe('pinch points', () => {
  it('TC-03 reports a 1-cell gap with open ends and ignores flush solids', () => {
    const [issue] = issuesFor(aisle(1), 'PINCH_POINT');
    expect(issue.cells).toEqual([{ x: 5, y: 5 }, { x: 5, y: 6 }]);
    expect(issue.message).toContain('Left Wall and Right Wall is 0.5 m wide');
    expect(issuesFor(aisle(0), 'PINCH_POINT')).toHaveLength(0);
  });

  it('does not flag an aisle whose end is flush with a wall or blocked by a solid', () => {
    const layout = aisle(1);
    layout.booths = [];
    const [left, right] = layout.obstacles;
    left.y = right.y = 0;
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);
    left.y = right.y = 5;
    layout.obstacles.push({ id: 'end', label: 'End', x: 5, y: 4, widthCells: 1, heightCells: 1 });
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);
  });

  it('TC-26 reports a long 1-cell corridor once per pair', () => {
    const layout = presetC();
    layout.obstacles = [
      { id: 'first', label: 'First', x: 3, y: 3, widthCells: 4, heightCells: 14 },
      { id: 'second', label: 'Second', x: 8, y: 3, widthCells: 4, heightCells: 14 },
    ];
    const pinches = issuesFor(layout, 'PINCH_POINT');
    expect(pinches).toHaveLength(1);
    expect(pinches[0].cells).toHaveLength(14);
    expect(issuesFor({ ...layout, obstacles: [...layout.obstacles].reverse() }, 'PINCH_POINT')).toEqual(pinches);
  });
});

describe('electrical audit', () => {
  it('TC-05 reports Outlet B at 2200 W against a 1500 W breaker', () => {
    const audit = auditLayout(presetA());
    expect(audit.outletLoads.find(load => load.outletId === 'outlet-b')).toMatchObject({
      loadWatts: 2200, limitWatts: 1500, band: 'red',
    });
    expect(audit.issues.find(issue => issue.ruleCode === 'BREAKER_OVERLOAD')?.message).toContain('2200 W / 1500 W (146.7%)');
  });

  it('TC-06 treats exact capacity as amber and recalculates at 120 V', () => {
    const layout = presetA();
    layout.appliances.find(item => item.id === 'gym-kettle')!.watts = 500;
    expect(issuesFor(layout, 'BREAKER_OVERLOAD')).toHaveLength(0);
    expect(auditLayout(layout).outletLoads[1]).toMatchObject({ loadWatts: 1500, percent: 100, band: 'amber' });
    layout.room.voltage = 120;
    expect(auditLayout(layout).outletLoads[1]).toMatchObject({ loadWatts: 1500, limitWatts: 1800, band: 'amber' });
    layout.outlets[1].breakerAmps = 20;
    expect(auditLayout(layout).outletLoads[1]).toMatchObject({ limitWatts: 2400, band: 'green' });
  });

  it.each([
    [79.9, 'green'], [80.0, 'green'], [80.1, 'amber'], [100, 'amber'], [100.1, 'red'],
  ])('TC-26 classifies %s%% as %s', (percent, band) => {
    expect(loadBand(percent)).toBe(band);
  });

  it('flags each cord once and excludes sampled points inside solids', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Demo Desk', category: 'Tech/Demo', x: 3, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    layout.outlets[1].offsetCells = 4;
    layout.obstacles = [{ id: 'block', label: 'Crate', x: 9, y: 4, widthCells: 2, heightCells: 2 }];
    layout.appliances = [{ id: 'amp', boothId: 'desk', outletId: 'outlet-east', applianceName: 'Amp', watts: 80 }];
    const result = auditLayout(layout);
    const crossings = result.issues.filter(issue => issue.ruleCode === 'CORD_CROSSING');
    expect(crossings).toHaveLength(1);
    expect(crossings[0].targetIds).toContain('amp');
    expect(crossings[0].cells).toContainEqual({ x: 6, y: 4 });
    expect(crossings[0].cells.some(cell => cell.x === 9 || cell.x === 10)).toBe(false);
    expect(crossings[0].cells.every(cell => result.reachableCells.has(cellKey(cell.x, cell.y)))).toBe(true);
    expect(new Set(crossings[0].cells.map(cell => cellKey(cell.x, cell.y))).size).toBe(crossings[0].cells.length);
  });
});

describe('acoustic proximity and venue presets', () => {
  it.each([[20, '2.0', 1], [16, '4.0', 0], [15, '4.5', 0]])(
    'TC-08 handles a booth at x=%s with %s m of separation', (x, distance, count) => {
      const layout = presetB();
      layout.booths.find(booth => booth.id === 'sensory-lounge')!.x = x;
      const issues = issuesFor(layout, 'ACOUSTIC_CONFLICT');
      expect(issues).toHaveLength(count);
      if (count) expect(issues[0].message).toContain(`${distance} m`);
    },
  );

  it('TC-09 Gym Fair has exactly the three demo issues and both edits clear them', () => {
    const layout = presetA();
    const initial = auditLayout(layout);
    expect(initial.issues.map(issue => [issue.ruleCode, issue.targetIds])).toEqual([
      ['UNREACHABLE_BOOTH', ['robotics']],
      ['PINCH_POINT', ['bleachers', 'book-swap']],
      ['BREAKER_OVERLOAD', ['outlet-b']],
    ]);
    expect(initial.issues[1].cells).toEqual([{ x: 6, y: 10 }, { x: 6, y: 11 }]);
    const book = layout.booths.find(booth => booth.id === 'book-swap')!;
    const moved = { ...book, x: 9, y: 6 };
    expect(canPlace(layout, moved, book.id)).toBe(true);
    layout.booths = layout.booths.map(booth => booth.id === book.id ? moved : booth);
    expect(auditLayout(layout).issues.map(issue => issue.ruleCode)).toEqual(['BREAKER_OVERLOAD']);
    layout.appliances.find(appliance => appliance.id === 'gym-kettle')!.outletId = 'outlet-c';
    const fixed = auditLayout(layout);
    expect(fixed.issues).toHaveLength(0);
    expect(fixed.outletLoads[1]).toMatchObject({ loadWatts: 1000, limitWatts: 1500, band: 'green' });
    expect(fixed.outletLoads[2]).toMatchObject({ loadWatts: 1200, percent: 80, band: 'green' });
  });

  it('Community Market Hall has one acoustic issue and moving the lounge clears it', () => {
    const layout = presetB();
    const issues = auditLayout(layout).issues;
    expect(issues.map(issue => issue.ruleCode)).toEqual(['ACOUSTIC_CONFLICT']);
    expect(issues[0].message).toContain('2.0 m');
    const lounge = layout.booths.find(booth => booth.id === 'sensory-lounge')!;
    const moved = { ...lounge, x: 7, y: 20 };
    expect(canPlace(layout, moved, lounge.id)).toBe(true);
    Object.assign(lounge, moved);
    expect(auditLayout(layout).issues).toHaveLength(0);
  });

  it('Blank Venue starts with zero issues', () => {
    expect(auditLayout(presetC()).issues).toHaveLength(0);
  });

  it('each preset factory returns an independently editable layout', () => {
    for (const create of [presetA, presetB, presetC]) {
      const layout = create();
      const expected = create();
      layout.room.voltage = 230;
      layout.doors[0].offsetCells = 1;
      expect(create()).toEqual(expected);
    }
  });
});

describe('placement constraints', () => {
  it('detects overlap and allows edge contact, self-exclusion and empty space', () => {
    const layout = presetA();
    const [robotics] = layout.booths;
    const touching = { x: 4, y: 0, widthCells: 4, heightCells: 4 };
    const overlapping = { ...touching, x: 3 };
    expect(rectsOverlap(robotics, touching)).toBe(false);
    expect(rectsOverlap(robotics, overlapping)).toBe(true);
    expect(canPlace(layout, touching)).toBe(true);
    expect(canPlace(layout, overlapping)).toBe(false);
    expect(canPlace(layout, robotics, robotics.id)).toBe(true);
    expect(canPlace(layout, { ...touching, x: 7 }, robotics.id)).toBe(false);
    expect(canPlace(layout, { ...touching, x: -1 })).toBe(false);
    expect(canPlace(layout, { ...touching, widthCells: 0 })).toBe(false);
  });
});
