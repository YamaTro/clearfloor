import { describe, expect, it } from 'vitest';
import { auditLayout, canPlace, cellKey, doorClearZone, formatLoadPercent, isReachable, loadBand, outletPoint,
  reachableCellCount, rectsOverlap } from './audit';
import { presetA, presetB, presetC } from './presets';
import type { AuditIssue, Door, Layout, Outlet, Room, Wall } from './types';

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
    const layout = aisle(3);
    const result = auditLayout(layout);
    expect(result.issues).toEqual([]);
    expect(isReachable(layout, result, 5, 2)).toBe(true);
    expect(isReachable(layout, result, 6, 2)).toBe(true);
    expect(isReachable(layout, result, 4, 5)).toBe(false);
  });

  it('TC-02 cannot reach a booth through a 2-cell choke', () => {
    const layout = aisle(2);
    const result = auditLayout(layout);
    expect(isReachable(layout, result, 5, 2)).toBe(false);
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

  it('needs both cells of a two-cell front edge to be reachable', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Front Desk', category: 'Info', x: 12, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    // The stool takes the left front cell, so only one of the two front cells stays reachable.
    layout.obstacles = [{ id: 'stool', label: 'Stool', x: 12, y: 6, widthCells: 1, heightCells: 1 }];

    const blocked = issuesFor(layout, 'UNREACHABLE_BOOTH');
    expect(blocked.map(issue => issue.targetIds)).toEqual([['desk']]);
    expect(blocked[0].cells).toEqual([{ x: 12, y: 6 }, { x: 13, y: 6 }]);

    layout.obstacles = [];
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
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

  it('does not seed BFS from an entrance whose doorway wall edge is blocked', () => {
    const layout = presetC();
    layout.obstacles.push({ id: 'door-block', label: 'Door Block', x: 13, y: 19, widthCells: 3, heightCells: 1 });
    const result = auditLayout(layout);
    expect(reachableCellCount(result)).toBe(0);
    expect(issuesFor(layout, 'EXIT_BLOCKED').map(issue => issue.targetIds)).toEqual([['north-exit']]);
  });

  it('flags a fire exit when a partial choke prevents a 3x3 wheelchair from entering its zone', () => {
    const layout = presetC();
    // North exit clear zone is x=13..15, y=0..2. Blocking x=12,y=0..1, x=16,y=0..2 and x=15,y=3..4
    // leaves the 3x3 exit zone empty and lets a 3x3 footprint graze (13,2)-(14,2) without entering (13,0).
    layout.obstacles.push(
      { id: 'left-wing', label: 'Left Wing', x: 12, y: 0, widthCells: 1, heightCells: 2 },
      { id: 'right-wall', label: 'Right Wall', x: 16, y: 0, widthCells: 1, heightCells: 3 },
      { id: 'right-choke', label: 'Right Choke', x: 15, y: 3, widthCells: 4, heightCells: 2 },
    );
    const result = auditLayout(layout);
    expect(isReachable(layout, result, 13, 2)).toBe(true);
    expect(result.issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED').map(issue => issue.targetIds)).toEqual([['north-exit']]);
  });

  it('seeds disconnected areas from both entrances without seeding from the fire exit', () => {
    const layout = presetC();
    layout.doors = [
      { id: 'west-entry', label: 'West Entry', kind: 'entrance', wall: 'W', offsetCells: 8, widthCells: 3 },
      { id: 'east-entry', label: 'East Entry', kind: 'entrance', wall: 'E', offsetCells: 8, widthCells: 3 },
      { id: 'east-exit', label: 'East Exit', kind: 'fire_exit', wall: 'N', offsetCells: 21, widthCells: 3 },
    ];
    layout.obstacles = [{ id: 'divider', label: 'Divider', x: 14, y: 0, widthCells: 1, heightCells: 20 }];
    layout.booths = [
      { id: 'west-desk', name: 'West Desk', category: 'Info', x: 3, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
      { id: 'east-desk', name: 'East Desk', category: 'Info', x: 21, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];

    const both = auditLayout(layout);
    expect(both.issues).toEqual([]);
    expect(isReachable(layout, both, 14, 8)).toBe(false);

    layout.doors = layout.doors.filter(door => door.id !== 'east-entry');
    const westOnly = auditLayout(layout);
    expect(westOnly.issues.map(issue => [issue.ruleCode, issue.targetIds])).toEqual([
      ['UNREACHABLE_BOOTH', ['east-desk']],
      ['EXIT_BLOCKED', ['east-exit']],
    ]);
    expect(isReachable(layout, westOnly, 3, 6)).toBe(true);
    expect(isReachable(layout, westOnly, 21, 6)).toBe(false);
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

  it('does not flag a gap filled by a third solid between two solids', () => {
    const layout = aisle(1);
    layout.booths = [];
    layout.obstacles.push({ id: 'filler', label: 'Filler', x: 5, y: 5, widthCells: 1, heightCells: 2 });
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);
  });

  it('TC-27 reports a gap only while the aisle stays open on both sides of it', () => {
    const layout = presetC();
    layout.booths = [];
    layout.obstacles = [
      { id: 'a', label: 'A', x: 2, y: 4, widthCells: 4, heightCells: 4 },
      { id: 'b', label: 'B', x: 8, y: 6, widthCells: 4, heightCells: 4 },
    ];
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(1);

    // A solid that closes one side of the gap turns the aisle into a dead end.
    layout.obstacles.push({ id: 'cap', label: 'Cap', x: 6, y: 5, widthCells: 2, heightCells: 1 });
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);

    // One open cell on that side is enough to keep the aisle a through route.
    layout.obstacles[2].widthCells = 1;
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(1);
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

  it.each([
    [799, 'green', 0],
    [800, 'green', 0],
    [801, 'amber', 0],
    [1000, 'amber', 0],
    [1001, 'red', 1],
  ])('TC-26 auditLayout classifies %s W / 1000 W as %s with %s overload error', (watts, band, errors) => {
    const layout = presetC();
    layout.room.defaultBreakerAmps = 10; // 100 V * 10 A = 1000 W
    layout.booths = [
      { id: 'tea', name: 'Tea Booth', category: 'Food', x: 0, y: 8, widthCells: 4, heightCells: 4, rotationDeg: 90 },
    ];
    layout.appliances = [
      { id: 'heater', boothId: 'tea', outletId: 'outlet-west', applianceName: 'Heater', watts },
    ];
    const result = auditLayout(layout);
    expect(result.outletLoads.find(load => load.outletId === 'outlet-west')?.band).toBe(band);
    expect(result.issues.filter(issue => issue.ruleCode === 'BREAKER_OVERLOAD')).toHaveLength(errors);
  });

  it('TC-07 flags a West booth cord crossing to an East outlet and clears when moved to West outlet', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'west-booth', name: 'West Booth', category: 'Food', x: 0, y: 8, widthCells: 4, heightCells: 4, rotationDeg: 90 },
    ];
    layout.appliances = [
      { id: 'kettle', boothId: 'west-booth', outletId: 'outlet-east', applianceName: 'Kettle', watts: 1200 },
    ];
    const across = issuesFor(layout, 'CORD_CROSSING');
    expect(across).toHaveLength(1);
    expect(across[0].targetIds).toEqual(['west-booth', 'outlet-east', 'kettle']);
    expect(across[0].cells.length).toBeGreaterThan(0);

    layout.appliances[0].outletId = 'outlet-west';
    expect(issuesFor(layout, 'CORD_CROSSING')).toHaveLength(0);
  });

  it('TC-07 flags each cord once and excludes sampled points inside solids', () => {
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
    expect(crossings[0].cells.every(cell => isReachable(layout, result, cell.x, cell.y))).toBe(true);
    expect(new Set(crossings[0].cells.map(cell => cellKey(cell.x, cell.y))).size).toBe(crossings[0].cells.length);
  });

  it('marks cells crossed by a diagonal cord and excludes cells touched only at a corner', () => {
    const layout = presetC();
    layout.room = { ...layout.room, widthCells: 8, heightCells: 8 };
    layout.doors = [{ ...layout.doors[0], offsetCells: 3 }];
    layout.outlets = [{ ...layout.outlets[1], offsetCells: 4 }];
    layout.booths = [
      { id: 'demo', name: 'Demo', category: 'Tech/Demo', x: 0, y: 0, widthCells: 2, heightCells: 2, rotationDeg: 90 },
    ];
    layout.appliances = [{ id: 'amp', boothId: 'demo', outletId: 'outlet-east', applianceName: 'Amp', watts: 80 }];

    const result = auditLayout(layout);
    // The segment from (1,1) to (8,4.5) grazes the corners of two reachable cells at (3,2).
    expect(isReachable(layout, result, 3, 1)).toBe(true);
    expect(isReachable(layout, result, 2, 2)).toBe(true);
    expect(result.issues.filter(issue => issue.ruleCode === 'CORD_CROSSING')).toMatchObject([{
      targetIds: ['demo', 'outlet-east', 'amp'],
      cells: [{ x: 2, y: 1 }, { x: 3, y: 2 }, { x: 4, y: 2 }, { x: 5, y: 3 }, { x: 6, y: 3 }, { x: 7, y: 4 }],
    }]);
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

  it('TC-08 handles diagonal acoustic separation across the 4.0 m threshold', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'stage', name: 'Stage', category: 'Stage/Loud', x: 0, y: 0, widthCells: 4, heightCells: 4, rotationDeg: 0 },
      { id: 'quiet', name: 'Quiet', category: 'Quiet/Sensory', x: 9, y: 9, widthCells: 4, heightCells: 4, rotationDeg: 180 },
    ];
    // dx = 5 cells, dy = 5 cells -> hypot(5, 5) * 0.5 = 3.535 m < 4.0 m
    expect(issuesFor(layout, 'ACOUSTIC_CONFLICT')).toHaveLength(1);
    // dx = 6 cells, dy = 6 cells -> hypot(6, 6) * 0.5 = 4.243 m >= 4.0 m
    layout.booths[1].x = 10;
    layout.booths[1].y = 10;
    expect(issuesFor(layout, 'ACOUSTIC_CONFLICT')).toHaveLength(0);
  });

  it('TC-14 completes 100 audit passes on 40x28 Preset A with median and p95 under 10 ms', () => {
    const layout = presetA();
    // Warm up JIT before sampling timings.
    for (let i = 0; i < 5; i++) auditLayout(layout);
    const samples: number[] = [];
    for (let i = 0; i < 100; i++) {
      const start = performance.now();
      auditLayout(layout);
      samples.push(performance.now() - start);
    }
    samples.sort((a, b) => a - b);
    const median = samples[50];
    const p95 = samples[94];
    expect(median).toBeLessThan(10);
    expect(p95).toBeLessThan(10);
  });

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

  it('handles an completely empty layout, a very small 2x2 room, and a max 60x40 room cleanly', () => {
    const empty: Layout = {
      schemaVersion: 1,
      title: 'Empty Room',
      presetId: 'custom',
      room: { widthCells: 16, heightCells: 12, cellSizeMeters: 0.5, voltage: 100, defaultBreakerAmps: 15 },
      booths: [], obstacles: [], doors: [], outlets: [], appliances: [],
    };
    const emptyAudit = auditLayout(empty);
    expect(emptyAudit.issues).toEqual([]);
    expect(reachableCellCount(emptyAudit)).toBe(0);
    expect(emptyAudit.outletLoads).toEqual([]);

    const tiny: Layout = {
      ...empty,
      room: { ...empty.room, widthCells: 2, heightCells: 2 },
      booths: [{ id: 'b1', name: 'Mini Desk', category: 'Info', x: 0, y: 0, widthCells: 1, heightCells: 1, rotationDeg: 0 }],
    };
    const tinyAudit = auditLayout(tiny);
    expect(reachableCellCount(tinyAudit)).toBe(0);
    expect(tinyAudit.issues.map(issue => issue.ruleCode)).toEqual(['UNREACHABLE_BOOTH']);

    const large: Layout = {
      ...presetC(),
      room: { ...presetC().room, widthCells: 60, heightCells: 40 },
    };
    const largeAudit = auditLayout(large);
    expect(largeAudit.issues).toEqual([]);
    expect(reachableCellCount(largeAudit)).toBe(60 * 40);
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

describe('modeled wall geometry', () => {
  const room: Room = { widthCells: 20, heightCells: 16, cellSizeMeters: 0.5, voltage: 100, defaultBreakerAmps: 15 };
  const door = (wall: Wall, offsetCells: number, widthCells: number): Door =>
    ({ id: 'd', label: 'Door', kind: 'fire_exit', wall, offsetCells, widthCells });
  const outlet = (wall: Wall, offsetCells: number): Outlet =>
    ({ id: 'o', label: 'Outlet', wall, offsetCells, breakerAmps: null });

  it('reserves a three-cell clear zone inside every wall, never deeper than the room', () => {
    expect(doorClearZone(room, door('N', 2, 5))).toEqual({ x: 2, y: 0, widthCells: 5, heightCells: 3 });
    expect(doorClearZone(room, door('S', 2, 5))).toEqual({ x: 2, y: 13, widthCells: 5, heightCells: 3 });
    expect(doorClearZone(room, door('E', 2, 5))).toEqual({ x: 17, y: 2, widthCells: 3, heightCells: 5 });
    expect(doorClearZone(room, door('W', 2, 5))).toEqual({ x: 0, y: 2, widthCells: 3, heightCells: 5 });

    // A room shallower than the footprint keeps a clear zone that fits inside the room.
    const flat: Room = { ...room, heightCells: 2 };
    expect(doorClearZone(flat, door('N', 2, 3))).toEqual({ x: 2, y: 0, widthCells: 3, heightCells: 2 });
  });

  it('places the outlet point on the wall the outlet sits on', () => {
    expect(outletPoint(room, outlet('N', 2))).toEqual({ x: 2.5, y: 0 });
    expect(outletPoint(room, outlet('S', 2))).toEqual({ x: 2.5, y: 16 });
    expect(outletPoint(room, outlet('E', 2))).toEqual({ x: 20, y: 2.5 });
    expect(outletPoint(room, outlet('W', 2))).toEqual({ x: 0, y: 2.5 });
  });
});

describe('placement constraints', () => {
  it('keeps a placed solid on the grid and inside the room', () => {
    const layout = presetC(); // 30 x 20 cells, no solids
    const inside = { x: 26, y: 16, widthCells: 3, heightCells: 3 };
    expect(canPlace(layout, inside)).toBe(true);
    // Flush with the right and bottom walls is still inside the room.
    expect(canPlace(layout, { ...inside, x: 27 })).toBe(true);
    expect(canPlace(layout, { ...inside, y: 17 })).toBe(true);
    // Hanging over the right or bottom wall is refused.
    expect(canPlace(layout, { ...inside, x: 28 })).toBe(false);
    expect(canPlace(layout, { ...inside, y: 18 })).toBe(false);
    // Half a cell is not a cell.
    expect(canPlace(layout, { ...inside, x: 26.5 })).toBe(false);
    expect(canPlace(layout, { ...inside, widthCells: 2.5 })).toBe(false);
    // A rectangle with no height occupies nothing.
    expect(canPlace(layout, { ...inside, heightCells: 0 })).toBe(false);
  });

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

describe('dense layouts, issue identity and modeled loads', () => {
  /**
   * Independent implementation of the documented pinch rule: two solids separated by a 1- or
   * 2-cell gap along one axis, overlapping along the other, with an open aisle on both sides
   * of the gap. Used to prove the engine's pairwise scan reports exactly the same pairs.
   */
  function referencePinchPairs(layout: Layout): string[] {
    const solids = [
      ...layout.booths.map(item => ({ id: item.id, x: item.x, y: item.y, w: item.widthCells, h: item.heightCells })),
      ...layout.obstacles.map(item => ({ id: item.id, x: item.x, y: item.y, w: item.widthCells, h: item.heightCells })),
    ];
    const open = (x: number, y: number) => x >= 0 && y >= 0
      && x < layout.room.widthCells && y < layout.room.heightCells
      && !solids.some(solid => x >= solid.x && x < solid.x + solid.w && y >= solid.y && y < solid.y + solid.h);
    const pairs: string[] = [];
    for (let i = 0; i < solids.length; i++) {
      for (let j = i + 1; j < solids.length; j++) {
        const a = solids[i];
        const b = solids[j];
        const overlapX = a.x < b.x + b.w && b.x < a.x + a.w;
        const overlapY = a.y < b.y + b.h && b.y < a.y + a.h;
        const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
        const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
        let found = false;
        if ((gapX === 1 || gapX === 2) && overlapY) {
          const left = a.x <= b.x ? a : b;
          const right = a.x <= b.x ? b : a;
          const gapStart = left.x + left.w;
          const gapEnd = right.x;
          const bandStart = Math.max(a.y, b.y);
          const bandEnd = Math.min(a.y + a.h, b.y + b.h);
          let allOpen = true;
          let openBefore = false;
          let openAfter = false;
          for (let x = gapStart; x < gapEnd; x++) {
            for (let y = bandStart; y < bandEnd; y++) if (!open(x, y)) allOpen = false;
            if (open(x, bandStart - 1)) openBefore = true;
            if (open(x, bandEnd)) openAfter = true;
          }
          found = allOpen && openBefore && openAfter;
        } else if ((gapY === 1 || gapY === 2) && overlapX) {
          const top = a.y <= b.y ? a : b;
          const bottom = a.y <= b.y ? b : a;
          const gapStart = top.y + top.h;
          const gapEnd = bottom.y;
          const bandStart = Math.max(a.x, b.x);
          const bandEnd = Math.min(a.x + a.w, b.x + b.w);
          let allOpen = true;
          let openBefore = false;
          let openAfter = false;
          for (let y = gapStart; y < gapEnd; y++) {
            for (let x = bandStart; x < bandEnd; x++) if (!open(x, y)) allOpen = false;
            if (open(bandStart - 1, y)) openBefore = true;
            if (open(bandEnd, y)) openAfter = true;
          }
          found = allOpen && openBefore && openAfter;
        }
        if (found) pairs.push([a.id, b.id].sort().join('|'));
      }
    }
    return pairs;
  }

  function enginePinchPairs(layout: Layout): string[] {
    return auditLayout(layout).issues
      .filter(issue => issue.ruleCode === 'PINCH_POINT')
      .map(issue => [...issue.targetIds].sort().join('|'))
      .sort();
  }

  it('TC-28 reports exactly the pinch pairs a brute-force scan finds on dense and random layouts', () => {
    const dense: Layout = {
      ...presetC(),
      room: { ...presetC().room, widthCells: 60, heightCells: 40 },
      booths: [],
      obstacles: [],
    };
    for (let y = 0; y < 40; y += 2) {
      for (let x = 0; x < 60; x += 2) {
        dense.obstacles.push({ id: `s${x}-${y}`, label: `S ${x} ${y}`, x, y, widthCells: 1, heightCells: 1 });
      }
    }
    const densePairs = enginePinchPairs(dense);
    expect(densePairs.length).toBeGreaterThan(0);
    expect(new Set(densePairs).size).toBe(densePairs.length);
    expect(densePairs).toEqual(referencePinchPairs(dense).sort());

    let seed = 20261222;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let round = 0; round < 40; round++) {
      const layout = presetC();
      layout.obstacles = [];
      for (let i = 0; i < 14; i++) {
        const width = 1 + Math.floor(random() * 4);
        const height = 1 + Math.floor(random() * 4);
        const x = Math.floor(random() * (30 - width));
        const y = Math.floor(random() * (20 - height));
        const overlaps = layout.obstacles.some(other => other.x < x + width && x < other.x + other.widthCells
          && other.y < y + height && y < other.y + other.heightCells);
        if (overlaps) continue;
        layout.obstacles.push({ id: `o${i}`, label: `O ${i}`, x, y, widthCells: width, heightCells: height });
      }
      expect(enginePinchPairs(layout)).toEqual(referencePinchPairs(layout).sort());
    }
  });

  it('TC-28 audits a fully packed room without re-scanning every pair twice', () => {
    const packed: Layout = {
      ...presetC(),
      room: { ...presetC().room, widthCells: 60, heightCells: 40 },
      booths: [],
      obstacles: [],
    };
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 60; x++) {
        packed.obstacles.push({ id: `s${x}-${y}`, label: `S ${x} ${y}`, x, y, widthCells: 1, heightCells: 1 });
      }
    }
    const start = performance.now();
    const result = auditLayout(packed);
    const elapsed = performance.now() - start;
    // Touching solids leave no pinch, but every pair is still compared. The scan is pruned to
    // the geometrically possible pairs, so a full 60 x 40 room stays far below the ~1.2 s an
    // unpruned pairwise scan needs for the same 2.88 million pairs.
    expect(result.issues.filter(issue => issue.ruleCode === 'PINCH_POINT')).toHaveLength(0);
    expect(elapsed).toBeLessThan(500);
  });
  it('TC-29 keeps every issue id unique when imported ids contain the separator', () => {
    const layout: Layout = {
      ...presetC(),
      booths: [],
      obstacles: [
        { id: 'a', label: 'A', x: 4, y: 4, widthCells: 4, heightCells: 4 },
        { id: 'b:c', label: 'BC', x: 9, y: 4, widthCells: 4, heightCells: 4 },
        { id: 'a:b', label: 'AB', x: 4, y: 12, widthCells: 4, heightCells: 4 },
        { id: 'c', label: 'C', x: 9, y: 12, widthCells: 4, heightCells: 4 },
      ],
    };
    const result = auditLayout(layout);
    const pinches = result.issues.filter(issue => issue.ruleCode === 'PINCH_POINT');
    expect(pinches).toHaveLength(2);
    expect(new Set(pinches.map(issue => issue.id)).size).toBe(2);
    expect(new Set(result.issues.map(issue => issue.id)).size).toBe(result.issues.length);
  });

  it('TC-30 reports extreme modeled loads without NaN or Infinity', () => {
    expect(formatLoadPercent(146.6666)).toBe('146.7%');
    expect(formatLoadPercent(0)).toBe('0.0%');
    expect(formatLoadPercent(Number.POSITIVE_INFINITY)).toBe('over capacity');
    expect(formatLoadPercent(Number.NaN)).toBe('over capacity');
    expect(formatLoadPercent(6.6e306)).toBe('over 999999%');

    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 12, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    layout.appliances = [
      { id: 'amp', boothId: 'desk', outletId: 'outlet-east', applianceName: 'Amp', watts: 1e308 },
    ];
    const [overload] = auditLayout(layout).issues.filter(issue => issue.ruleCode === 'BREAKER_OVERLOAD');
    expect(overload).toBeDefined();
    expect(overload.message).not.toMatch(/NaN|Infinity/);
    expect(overload.message).toContain('over 999999%');
  });
});
