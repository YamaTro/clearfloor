import { describe, expect, it } from 'vitest';
import { auditLayout, doorClearZone, entranceRouteBlocker, exitOpeningFitsFootprint, exitZoneFitsFootprint, isReachable,
  reachableCellCount } from './audit';
import { presetC } from './presets';
import type { AuditIssue, Door, Layout, Room, Wall } from './types';

function issuesFor(layout: Layout, ruleCode: AuditIssue['ruleCode']): AuditIssue[] {
  return auditLayout(layout).issues.filter(issue => issue.ruleCode === ruleCode);
}

function blank(room?: Partial<Room>): Layout {
  return {
    ...presetC(),
    room: { ...presetC().room, ...room },
    booths: [], obstacles: [], doors: [], outlets: [], appliances: [],
  };
}

describe('pinch gap widths', () => {
  // The rule names a 1-cell (0.5 m) or 2-cell (1.0 m) gap. A 3-cell gap is already the
  // 1.5 m wheelchair width, so it is an aisle, not a pinch.
  const aisle = (gap: number, axis: 'x' | 'y'): Layout => {
    const layout = blank();
    const first = axis === 'x'
      ? { id: 'a', label: 'A', x: 2, y: 4, widthCells: 4, heightCells: 4 }
      : { id: 'a', label: 'A', x: 4, y: 2, widthCells: 4, heightCells: 4 };
    const second = axis === 'x'
      ? { id: 'b', label: 'B', x: 6 + gap, y: 4, widthCells: 4, heightCells: 4 }
      : { id: 'b', label: 'B', x: 4, y: 6 + gap, widthCells: 4, heightCells: 4 };
    layout.obstacles = [first, second];
    return layout;
  };

  it.each([1, 2])('reports a %i-cell gap as a narrow aisle', gap => {
    const [issue] = issuesFor(aisle(gap, 'x'), 'PINCH_POINT');
    expect(issue).toBeDefined();
    expect(issue.message).toContain(`is ${(gap * 0.5).toFixed(1)} m wide`);
  });

  it.each([3, 4, 5])('does not report a %i-cell gap, which is at least 1.5 m wide', gap => {
    expect(issuesFor(aisle(gap, 'x'), 'PINCH_POINT')).toHaveLength(0);
  });

  it('applies the same gap widths on the vertical axis', () => {
    expect(issuesFor(aisle(1, 'y'), 'PINCH_POINT')).toHaveLength(1);
    expect(issuesFor(aisle(2, 'y'), 'PINCH_POINT')).toHaveLength(1);
    expect(issuesFor(aisle(3, 'y'), 'PINCH_POINT')).toHaveLength(0);
  });

  it('reports one warning per pair even when the gap runs a long way', () => {
    const layout = blank();
    layout.obstacles = [
      { id: 'a', label: 'A', x: 2, y: 3, widthCells: 4, heightCells: 12 },
      { id: 'b', label: 'B', x: 7, y: 3, widthCells: 4, heightCells: 12 },
    ];
    const pinches = issuesFor(layout, 'PINCH_POINT');
    expect(pinches).toHaveLength(1);
    expect(pinches[0].cells).toHaveLength(12);
  });

  it('does not report a gap that is closed on one side', () => {
    const layout = aisle(1, 'x');
    layout.obstacles.push({ id: 'cap', label: 'Cap', x: 6, y: 5, widthCells: 1, heightCells: 1 });
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);
  });

  it('does not report a gap whose band runs into the wall it is pressed against', () => {
    const layout = blank();
    layout.obstacles = [
      { id: 'a', label: 'A', x: 2, y: 0, widthCells: 4, heightCells: 2 },
      { id: 'b', label: 'B', x: 7, y: 0, widthCells: 4, heightCells: 2 },
    ];
    expect(issuesFor(layout, 'PINCH_POINT')).toHaveLength(0);
  });
});

describe('booth front edge', () => {
  it('passes a three-cell front when two of the three cells are reached', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Front Desk', category: 'Info', x: 12, y: 4, widthCells: 3, heightCells: 2, rotationDeg: 0 },
    ];
    // The stool takes the left front cell, so two of the three front cells stay reachable.
    layout.obstacles = [{ id: 'stool', label: 'Stool', x: 12, y: 6, widthCells: 1, heightCells: 1 }];
    const result = auditLayout(layout);
    expect(isReachable(layout, result, 12, 6)).toBe(false);
    expect(isReachable(layout, result, 13, 6)).toBe(true);
    expect(isReachable(layout, result, 14, 6)).toBe(true);
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });

  it('fails a three-cell front when only one of the three cells is reached', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Front Desk', category: 'Info', x: 12, y: 4, widthCells: 3, heightCells: 2, rotationDeg: 0 },
    ];
    layout.obstacles = [
      { id: 'left', label: 'Left', x: 12, y: 6, widthCells: 1, heightCells: 1 },
      { id: 'middle', label: 'Middle', x: 13, y: 6, widthCells: 1, heightCells: 1 },
    ];
    const result = auditLayout(layout);
    expect(isReachable(layout, result, 14, 6)).toBe(true);
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(1);
  });

  it.each([
    [0, 'south', { x: 10, y: 11, widthCells: 2, heightCells: 1 }, { x: 10, y: 7, widthCells: 2, heightCells: 1 }],
    [90, 'east', { x: 12, y: 8, widthCells: 1, heightCells: 3 }, { x: 9, y: 8, widthCells: 1, heightCells: 3 }],
    [180, 'north', { x: 10, y: 7, widthCells: 2, heightCells: 1 }, { x: 10, y: 11, widthCells: 2, heightCells: 1 }],
    [270, 'west', { x: 9, y: 8, widthCells: 1, heightCells: 3 }, { x: 12, y: 8, widthCells: 1, heightCells: 3 }],
  ] as const)('reads the front edge of a booth rotated %i as its %s side', (rotation, _side, front, other) => {
    const build = (blocker: { x: number; y: number; widthCells: number; heightCells: number }) => {
      const layout = presetC();
      layout.booths = [
        { id: 'desk', name: 'Desk', category: 'Info', x: 10, y: 8, widthCells: 2, heightCells: 3, rotationDeg: rotation },
      ];
      layout.obstacles = [{ id: 'block', label: 'Block', ...blocker }];
      return layout;
    };
    // Blocking the front edge leaves the booth unreachable; blocking the opposite side does not.
    expect(issuesFor(build(front), 'UNREACHABLE_BOOTH')).toHaveLength(1);
    expect(issuesFor(build(other), 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });
});

describe('boundary-touching placements', () => {
  const flush = (booth: { x: number; y: number; widthCells: number; heightCells: number; rotationDeg: 0 | 90 | 180 | 270 }) => {
    const layout = presetC();
    layout.booths = [{ id: 'desk', name: 'Desk', category: 'Info', ...booth }];
    layout.obstacles = [];
    return layout;
  };

  it('keeps a booth flush against a wall reachable when its front faces the room', () => {
    expect(issuesFor(flush({ x: 10, y: 0, widthCells: 3, heightCells: 2, rotationDeg: 0 }), 'UNREACHABLE_BOOTH')).toHaveLength(0);
    expect(issuesFor(flush({ x: 10, y: 18, widthCells: 3, heightCells: 2, rotationDeg: 180 }), 'UNREACHABLE_BOOTH')).toHaveLength(0);
    expect(issuesFor(flush({ x: 0, y: 8, widthCells: 2, heightCells: 3, rotationDeg: 90 }), 'UNREACHABLE_BOOTH')).toHaveLength(0);
    expect(issuesFor(flush({ x: 28, y: 8, widthCells: 2, heightCells: 3, rotationDeg: 270 }), 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });

  it('reports a booth flush against a wall whose front faces that wall', () => {
    expect(issuesFor(flush({ x: 10, y: 0, widthCells: 3, heightCells: 2, rotationDeg: 180 }), 'UNREACHABLE_BOOTH')).toHaveLength(1);
    expect(issuesFor(flush({ x: 10, y: 18, widthCells: 3, heightCells: 2, rotationDeg: 0 }), 'UNREACHABLE_BOOTH')).toHaveLength(1);
    expect(issuesFor(flush({ x: 0, y: 8, widthCells: 2, heightCells: 3, rotationDeg: 270 }), 'UNREACHABLE_BOOTH')).toHaveLength(1);
    expect(issuesFor(flush({ x: 28, y: 8, widthCells: 2, heightCells: 3, rotationDeg: 90 }), 'UNREACHABLE_BOOTH')).toHaveLength(1);
  });
});

describe('entrance width and seeding', () => {
  it('seeds the route from an entrance wider than the footprint', () => {
    const layout = blank();
    layout.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 1, widthCells: 4 }];
    layout.booths = [
      { id: 'far', name: 'Far Desk', category: 'Info', x: 24, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    const result = auditLayout(layout);
    expect(reachableCellCount(result)).toBeGreaterThan(0);
    expect(isReachable(layout, result, 24, 6)).toBe(true);
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });

  it('reaches the whole room from an entrance five cells wide', () => {
    const layout = blank();
    layout.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 5 }];
    expect(reachableCellCount(auditLayout(layout))).toBe(30 * 20);
  });

  it('names the entrance that stops the route from starting', () => {
    const narrow = blank();
    narrow.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 2 }];
    expect(entranceRouteBlocker(narrow)).toBe('too-narrow');

    const blocked = blank();
    blocked.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 3 }];
    blocked.obstacles = [{ id: 'crate', label: 'Crate', x: 6, y: 17, widthCells: 1, heightCells: 3 }];
    expect(entranceRouteBlocker(blocked)).toBe('blocked');

    const clear = blank();
    clear.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 3 }];
    expect(entranceRouteBlocker(clear)).toBe(null);

    // A second, usable entrance means the route can start somewhere.
    const mixed = blank();
    mixed.doors = [
      { id: 'narrow', label: 'Narrow', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 2 },
      { id: 'wide', label: 'Wide', kind: 'entrance', wall: 'S', offsetCells: 12, widthCells: 3 },
    ];
    expect(entranceRouteBlocker(mixed)).toBe(null);

    expect(entranceRouteBlocker(blank())).toBe(null);
  });

  // The route starts where a whole footprint fits inside the entrance clear zone, so a wide
  // entrance whose zone holds one blocked column can still start a route. Reporting that
  // entrance as blocked would blame it for an unreachable booth caused by something else.
  it('does not report a wide entrance as blocked while its clear zone still holds a clear footprint', () => {
    const layout = blank();
    layout.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 4 }];
    layout.obstacles = [{ id: 'crate', label: 'Crate', x: 5, y: 17, widthCells: 1, heightCells: 3 }];
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    expect(entranceRouteBlocker(layout)).toBe(null);
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });

  it('reports a wide entrance as blocked when no clear footprint fits its clear zone', () => {
    const layout = blank();
    layout.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 5 }];
    // Three of the five columns are blocked, leaving a two-cell gap that cannot hold the
    // three-cell wide footprint.
    layout.obstacles = [{ id: 'crate', label: 'Crate', x: 5, y: 17, widthCells: 3, heightCells: 3 }];
    expect(entranceRouteBlocker(layout)).toBe('blocked');
  });

  // Accepted limitation: the model has no "entrance too narrow" rule. A sub-1.5 m entrance
  // cannot hold the footprint the BFS needs, so nothing in the venue is reachable. The venue
  // sees the effect as unreachable booths and blocked exits, and the printed packet asks the
  // venue manager to confirm entrance widths on site.
  it('makes every booth unreachable when the entrance is narrower than the footprint', () => {
    const layout = blank();
    layout.doors = [
      { id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 2 },
      { id: 'exit', label: 'Exit', kind: 'fire_exit', wall: 'N', offsetCells: 5, widthCells: 3 },
    ];
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 5, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    const result = auditLayout(layout);
    expect(reachableCellCount(result)).toBe(0);
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH').map(issue => issue.targetIds)).toEqual([['desk']]);
    expect(issuesFor(layout, 'EXIT_BLOCKED').map(issue => issue.targetIds)).toEqual([['exit']]);
  });
});

describe('fire-exit clear zone', () => {
  const exitOn = (wall: Wall, widthCells: number, room?: Partial<Room>): Layout => {
    const layout = blank(room);
    layout.doors = [
      { id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 5, widthCells: 3 },
      { id: 'exit', label: 'Exit', kind: 'fire_exit', wall, offsetCells: 5, widthCells },
    ];
    return layout;
  };

  it.each(['N', 'S', 'E', 'W'] as const)('reports a %s exit narrower than the footprint as too narrow', wall => {
    const [issue] = issuesFor(exitOn(wall, 2), 'EXIT_BLOCKED');
    expect(issue.title).toBe('Fire exit is too narrow');
    expect(issue.message).toContain('is 1.0 m wide');
    expect(issue.message).not.toContain('solid');
  });

  it.each(['N', 'S', 'E', 'W'] as const)('accepts a %s exit three cells wide', wall => {
    const layout = exitOn(wall, 3);
    expect(issuesFor(layout, 'EXIT_BLOCKED')).toHaveLength(0);
    expect(exitZoneFitsFootprint(layout.room, layout.doors[1])).toBe(true);
    expect(exitOpeningFitsFootprint(layout.doors[1])).toBe(true);
  });

  it('names the depth when the room is too shallow for the clear zone', () => {
    const layout = exitOn('N', 3, { heightCells: 2 });
    const [issue] = issuesFor(layout, 'EXIT_BLOCKED');
    expect(issue.title).toBe('Fire exit is too narrow');
    expect(issue.message).toContain('1.0 m deep');
    expect(issue.message).not.toContain('1.5 m wide');
  });

  it('reports a solid in the zone, and only then, as a solid in the zone', () => {
    const layout = exitOn('N', 3);
    expect(issuesFor(layout, 'EXIT_BLOCKED')).toHaveLength(0);
    layout.obstacles.push({ id: 'crate', label: 'Crate', x: 6, y: 1, widthCells: 1, heightCells: 1 });
    const [issue] = issuesFor(layout, 'EXIT_BLOCKED');
    expect(issue.message).toContain('has a solid in its clear zone');
  });

  it('does not blame a solid for a clear zone that runs past the room wall', () => {
    // A three-cell room cannot hold a three-cell clear zone next to an off-the-wall door.
    const layout = blank({ widthCells: 3, heightCells: 3 });
    layout.doors = [{ id: 'exit', label: 'Exit', kind: 'fire_exit', wall: 'N', offsetCells: 1, widthCells: 3 }];
    const [issue] = issuesFor(layout, 'EXIT_BLOCKED');
    expect(issue).toBeDefined();
    expect(issue.message).not.toContain('solid');
  });

  it('keeps every reported cell inside the room', () => {
    const layout = blank({ widthCells: 3, heightCells: 3 });
    layout.doors = [{ id: 'exit', label: 'Exit', kind: 'fire_exit', wall: 'N', offsetCells: 1, widthCells: 3 }];
    for (const issue of auditLayout(layout).issues) {
      for (const cell of issue.cells) {
        expect(cell.x).toBeGreaterThanOrEqual(0);
        expect(cell.y).toBeGreaterThanOrEqual(0);
        expect(cell.x).toBeLessThan(layout.room.widthCells);
        expect(cell.y).toBeLessThan(layout.room.heightCells);
      }
    }
  });
});

describe('degenerate rooms and malformed layouts', () => {
  it.each([[4, 4], [3, 3], [2, 2], [1, 1]])('audits a %i x %i room without throwing', (width, height) => {
    const layout = blank({ widthCells: width, heightCells: height });
    layout.doors = [
      { id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 1, widthCells: 3 },
      { id: 'exit', label: 'Exit', kind: 'fire_exit', wall: 'N', offsetCells: 1, widthCells: 3 },
    ];
    expect(() => auditLayout(layout)).not.toThrow();
    const result = auditLayout(layout);
    expect(result.reachableCells.length).toBe(width * height);
    for (const issue of result.issues) {
      for (const cell of issue.cells) {
        expect(cell.x).toBeLessThan(width);
        expect(cell.y).toBeLessThan(height);
      }
    }
  });

  it('reaches every cell of a four-cell square room', () => {
    const layout = blank({ widthCells: 4, heightCells: 4 });
    layout.doors = [{ id: 'entry', label: 'Entry', kind: 'entrance', wall: 'S', offsetCells: 1, widthCells: 3 }];
    expect(reachableCellCount(auditLayout(layout))).toBe(16);
  });

  it('keeps the solid grid honest when a solid hangs over the wall', () => {
    const layout = presetC();
    // This solid runs two cells past the right wall. It must not mark the first cell of the
    // next row, which sits at the start of the next grid row.
    layout.obstacles.push({ id: 'over', label: 'Over', x: 29, y: 5, widthCells: 3, heightCells: 1 });
    const result = auditLayout(layout);
    expect(isReachable(layout, result, 0, 6)).toBe(true);
  });

  it('audits overlapping solids without throwing', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    layout.obstacles = [{ id: 'crate', label: 'Crate', x: 6, y: 6, widthCells: 4, heightCells: 4 }];
    expect(() => auditLayout(layout)).not.toThrow();
  });

  it('audits a booth with an unknown rotation instead of throwing', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'odd', name: 'Odd', category: 'Info', x: 4, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 45 as never },
    ];
    expect(() => auditLayout(layout)).not.toThrow();
    expect(issuesFor(layout, 'UNREACHABLE_BOOTH')).toHaveLength(0);
  });
});

describe('pinch pairs against an independent scan', () => {
  /**
   * Independent implementation of the documented pinch rule, used on layouts that place
   * solids flush against every wall as well as in open floor.
   */
  function referencePairs(layout: Layout): string[] {
    const solids = [
      ...layout.booths.map(item => ({ id: item.id, x: item.x, y: item.y, w: item.widthCells, h: item.heightCells })),
      ...layout.obstacles.map(item => ({ id: item.id, x: item.x, y: item.y, w: item.widthCells, h: item.heightCells })),
    ];
    const open = (x: number, y: number) => x >= 0 && y >= 0
      && x < layout.room.widthCells && y < layout.room.heightCells
      && !solids.some(s => x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h);
    const pairs: string[] = [];
    for (let i = 0; i < solids.length; i++) {
      for (let j = i + 1; j < solids.length; j++) {
        const a = solids[i], b = solids[j];
        const overlapX = a.x < b.x + b.w && b.x < a.x + a.w;
        const overlapY = a.y < b.y + b.h && b.y < a.y + a.h;
        const gapX = Math.max(a.x - (b.x + b.w), b.x - (a.x + a.w));
        const gapY = Math.max(a.y - (b.y + b.h), b.y - (a.y + a.h));
        let found = false;
        if ((gapX === 1 || gapX === 2) && overlapY) {
          const left = a.x <= b.x ? a : b, right = a.x <= b.x ? b : a;
          const start = left.x + left.w;
          const bandStart = Math.max(a.y, b.y), bandEnd = Math.min(a.y + a.h, b.y + b.h);
          let allOpen = true, before = false, after = false;
          for (let x = start; x < right.x; x++) {
            for (let y = bandStart; y < bandEnd; y++) if (!open(x, y)) allOpen = false;
            if (open(x, bandStart - 1)) before = true;
            if (open(x, bandEnd)) after = true;
          }
          found = allOpen && before && after;
        } else if ((gapY === 1 || gapY === 2) && overlapX) {
          const top = a.y <= b.y ? a : b, bottom = a.y <= b.y ? b : a;
          const start = top.y + top.h;
          const bandStart = Math.max(a.x, b.x), bandEnd = Math.min(a.x + a.w, b.x + b.w);
          let allOpen = true, before = false, after = false;
          for (let y = start; y < bottom.y; y++) {
            for (let x = bandStart; x < bandEnd; x++) if (!open(x, y)) allOpen = false;
            if (open(bandStart - 1, y)) before = true;
            if (open(bandEnd, y)) after = true;
          }
          found = allOpen && before && after;
        }
        if (found) pairs.push([a.id, b.id].sort().join('|'));
      }
    }
    return pairs.sort();
  }

  const enginePairs = (layout: Layout) => auditLayout(layout).issues
    .filter(issue => issue.ruleCode === 'PINCH_POINT')
    .map(issue => [...issue.targetIds].sort().join('|'))
    .sort();

  it('agrees with the independent scan on wall-flush and open-floor placements', () => {
    const layout = blank();
    // Two solids flush against the left wall, two against the top wall, and two in open floor.
    layout.obstacles = [
      { id: 'west-a', label: 'West A', x: 0, y: 2, widthCells: 3, heightCells: 4 },
      { id: 'west-b', label: 'West B', x: 4, y: 2, widthCells: 3, heightCells: 4 },
      { id: 'north-a', label: 'North A', x: 10, y: 0, widthCells: 4, heightCells: 3 },
      { id: 'north-b', label: 'North B', x: 10, y: 4, widthCells: 4, heightCells: 3 },
      { id: 'open-a', label: 'Open A', x: 18, y: 8, widthCells: 3, heightCells: 3 },
      { id: 'open-b', label: 'Open B', x: 22, y: 8, widthCells: 3, heightCells: 3 },
    ];
    layout.booths = [
      { id: 'booth', name: 'Booth', category: 'Info', x: 6, y: 12, widthCells: 2, heightCells: 4, rotationDeg: 90 },
    ];
    expect(enginePairs(layout)).toEqual(referencePairs(layout));
  });

  it('agrees with the independent scan across seeded random layouts', () => {
    let seed = 20261224;
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296;
      return seed / 4294967296;
    };
    for (let round = 0; round < 40; round++) {
      const layout = blank();
      for (let i = 0; i < 10; i++) {
        const width = 1 + Math.floor(random() * 4);
        const height = 1 + Math.floor(random() * 4);
        // Half the solids are pressed against a wall so the scan covers boundary cases.
        const x = random() < 0.5 ? 0 : Math.floor(random() * (30 - width));
        const y = random() < 0.5 ? 0 : Math.floor(random() * (20 - height));
        const overlaps = layout.obstacles.some(other => other.x < x + width && x < other.x + other.widthCells
          && other.y < y + height && y < other.y + other.heightCells);
        if (overlaps) continue;
        layout.obstacles.push({ id: `o${i}`, label: `O ${i}`, x, y, widthCells: width, heightCells: height });
      }
      expect(enginePairs(layout)).toEqual(referencePairs(layout));
    }
  });
});
