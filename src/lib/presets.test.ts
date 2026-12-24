import { describe, expect, it } from 'vitest';
import { auditLayout, isReachable, reachableCellCount } from './audit';
import { issueSummary } from './packet';
import { presetA, presetB, presetC, presets } from './presets';
import { moveSolid, reassignApplianceOutlet } from './state';
import type { AuditIssue, Layout } from './types';
import { issueFixHint } from './ux';

/**
 * The built-in preset walkthroughs, pinned against the audit engine.
 *
 * The edits are simulated through the editor's own functions - `moveSolid` is what the
 * arrow-key nudge calls and `reassignApplianceOutlet` is what the Inspector dropdown calls -
 * so a test fails if the documented walkthrough stops being applicable in the editor.
 */
function countsByRule(issues: AuditIssue[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const issue of issues) counts[issue.ruleCode] = (counts[issue.ruleCode] ?? 0) + 1;
  return counts;
}

/** One arrow-key press of the documented preset fix: a single 0.5 m grid cell. */
function nudge(layout: Layout, solidId: string, dx: number, dy: number): Layout {
  const solid = [...layout.booths, ...layout.obstacles].find(item => item.id === solidId)!;
  const moved = moveSolid(layout, solidId, solid.x + dx, solid.y + dy);
  expect(moved, 'the editor accepted the documented nudge').not.toBeNull();
  return moved!;
}

describe('preset A - Gym Fair: the documented 3 -> 1 -> 0 walkthrough', () => {
  it('opens with exactly three modeled issues: one unreachable booth, one narrow aisle, one overloaded breaker', () => {
    const layout = presetA();
    const { issues } = auditLayout(layout);

    expect(issues.map(issue => [issue.ruleCode, issue.severity, issue.targetIds])).toEqual([
      ['UNREACHABLE_BOOTH', 'error', ['robotics']],
      ['PINCH_POINT', 'warning', ['bleachers', 'book-swap']],
      ['BREAKER_OVERLOAD', 'error', ['outlet-b']],
    ]);
    expect(countsByRule(issues)).toEqual({ UNREACHABLE_BOOTH: 1, PINCH_POINT: 1, BREAKER_OVERLOAD: 1 });
    expect(issueSummary(auditLayout(layout))).toBe('3 modeled issues');
    expect(issues[0].message).toContain('Robotics Club');
    expect(issues[1].message).toBe('The gap between Bleacher Stack and Book & Zine Swap is 0.5 m wide.');
    expect(issues[2].message).toBe('Outlet B draws 2200 W / 1500 W (146.7%).');
  });

  it('stops the modeled route at the 0.5 m gap that leaves Robotics Club unreachable', () => {
    const layout = presetA();
    const audit = auditLayout(layout);

    // The only passage into the Robotics Club corner is the one-cell gap at x = 6.
    expect(isReachable(layout, audit, 6, 12)).toBe(true);
    expect(isReachable(layout, audit, 6, 11)).toBe(false);
    expect(isReachable(layout, audit, 6, 9)).toBe(false);
    // Robotics Club faces south, so its front edge is the row below the booth.
    expect([0, 1, 2, 3].map(x => isReachable(layout, audit, x, 4))).toEqual([false, false, false, false]);
    expect(audit.issues.find(issue => issue.ruleCode === 'PINCH_POINT')?.cells)
      .toEqual([{ x: 6, y: 10 }, { x: 6, y: 11 }]);
  });

  it('clears both access findings after the documented two-nudge move east', () => {
    let layout = presetA();

    // One nudge leaves a 1.0 m aisle, which is still too narrow for the 1.5 m footprint.
    layout = nudge(layout, 'book-swap', 1, 0);
    const afterOne = auditLayout(layout);
    expect(countsByRule(afterOne.issues)).toEqual({
      UNREACHABLE_BOOTH: 1, PINCH_POINT: 1, BREAKER_OVERLOAD: 1,
    });
    expect(afterOne.issues.find(issue => issue.ruleCode === 'PINCH_POINT')?.message)
      .toContain('is 1.0 m wide');

    // The documented second nudge opens the 1.5 m aisle.
    layout = nudge(layout, 'book-swap', 1, 0);
    expect(layout.booths.find(booth => booth.id === 'book-swap')).toMatchObject({ x: 9, y: 6 });
    const afterTwo = auditLayout(layout);
    expect(afterTwo.issues.map(issue => [issue.ruleCode, issue.targetIds])).toEqual([['BREAKER_OVERLOAD', ['outlet-b']]]);
    expect(issueSummary(afterTwo)).toBe('1 modeled issue');
    expect([0, 1, 2, 3].map(x => isReachable(layout, afterTwo, x, 4))).toEqual([true, true, true, true]);
    expect(reachableCellCount(afterTwo)).toBeGreaterThan(reachableCellCount(auditLayout(presetA())));
  });

  it('reaches zero modeled issues after the documented kettle reassignment', () => {
    const layout = reassignApplianceOutlet(
      nudge(nudge(presetA(), 'book-swap', 1, 0), 'book-swap', 1, 0),
      'gym-kettle',
      'outlet-c',
    );
    const audit = auditLayout(layout);

    expect(audit.issues).toHaveLength(0);
    expect(issueSummary(audit)).toBe('0 modeled issues');
    expect(audit.outletLoads.find(load => load.outletId === 'outlet-b')).toMatchObject({
      loadWatts: 1000, limitWatts: 1500, band: 'green',
    });
    expect(audit.outletLoads.find(load => load.outletId === 'outlet-c')).toMatchObject({
      loadWatts: 1200, limitWatts: 1500, percent: 80, band: 'green',
    });
    expect(audit.outletLoads.map(load => load.percent.toFixed(1)))
      .toEqual(['24.3', '66.7', '80.0', '30.0']);
  });

  it('offers the documented walkthrough as the in-app fix hints', () => {
    const layout = presetA();
    const { issues } = auditLayout(layout);
    const hints = Object.fromEntries(issues.map(issue => [issue.ruleCode, issueFixHint(issue, layout)]));

    expect(hints.PINCH_POINT).toBe('Move Book & Zine Swap east by 1.0 m to open a 1.5 m aisle.');
    expect(hints.BREAKER_OVERLOAD)
      .toContain('select Hot Tea & Cocoa and reassign Kettle (1200 W) from Outlet B to Outlet C');
    expect(hints.UNREACHABLE_BOOTH).toContain('Robotics Club');
  });
});

describe('Gym Fair variation - a booth move changes cord crossings', () => {
  it('flags fixed cords when their cells become reachable and clears the warnings when reach recedes', () => {
    const layout = presetA();
    layout.outlets = layout.outlets.map(outlet => outlet.id === 'outlet-a'
      ? { ...outlet, offsetCells: 6 }
      : outlet);
    const before = auditLayout(layout);
    expect(countsByRule(before.issues)).toEqual({
      UNREACHABLE_BOOTH: 1, PINCH_POINT: 1, BREAKER_OVERLOAD: 1,
    });

    // Only Book & Zine Swap moves. Robotics Club and Outlet A still anchor the same cords.
    const opened = moveSolid(layout, 'book-swap', 9, 6);
    expect(opened?.booths.find(booth => booth.id === 'book-swap')).toMatchObject({ x: 9, y: 6 });
    expect(opened!.booths.filter(booth => booth.id !== 'book-swap'))
      .toEqual(layout.booths.filter(booth => booth.id !== 'book-swap'));
    expect(opened!.outlets).toEqual(layout.outlets);
    expect(opened!.appliances).toEqual(layout.appliances);

    const after = auditLayout(opened!);
    expect(after.outletLoads).toEqual(before.outletLoads);
    expect(countsByRule(after.issues)).toEqual({ BREAKER_OVERLOAD: 1, CORD_CROSSING: 2 });
    const crossings = after.issues.filter(issue => issue.ruleCode === 'CORD_CROSSING');
    expect(crossings.map(issue => issue.targetIds)).toEqual([
      ['robotics', 'outlet-a', 'robotics-laptop'],
      ['robotics', 'outlet-a', 'projector'],
    ]);
    for (const { cells } of crossings) {
      expect(cells).toContainEqual({ x: 4, y: 1 });
      for (const { x, y } of cells) {
        expect(isReachable(layout, before, x, y)).toBe(false);
        expect(isReachable(opened!, after, x, y)).toBe(true);
      }
    }

    const restored = moveSolid(opened!, 'book-swap', 7, 6);
    expect(restored).toEqual(layout);
    expect(auditLayout(restored!)).toEqual(before);
  });
});

describe('preset B - Community Market Hall: the 4.0 m loud-quiet rule', () => {
  it('opens with exactly one modeled issue: the 2.0 m loud-quiet warning', () => {
    const layout = presetB();
    const { issues } = auditLayout(layout);

    expect(issues.map(issue => [issue.ruleCode, issue.severity, issue.targetIds])).toEqual([
      ['ACOUSTIC_CONFLICT', 'warning', ['folk-stage', 'sensory-lounge']],
    ]);
    expect(countsByRule(issues)).toEqual({ ACOUSTIC_CONFLICT: 1 });
    expect(issueSummary(auditLayout(layout))).toBe('1 modeled issue');
    expect(issues[0].message)
      .toBe('Acoustic Folk Stage and Sensory-Friendly Lounge are 2.0 m apart. Allow at least 4.0 m.');
  });

  it('clears the warning and every other finding when the lounge is moved clear of the stage', () => {
    const layout = presetB();
    const lounge = layout.booths.find(booth => booth.id === 'sensory-lounge')!;

    // Four cells west and three cells south is the nearest placement that keeps the
    // North Fire Exit zone clear while meeting the 4.0 m separation rule.
    const moved = moveSolid(layout, 'sensory-lounge', lounge.x - 4, lounge.y + 3);
    expect(moved).not.toBeNull();
    expect(moved!.booths.find(booth => booth.id === 'sensory-lounge')).toMatchObject({ x: 16, y: 3 });

    const audit = auditLayout(moved!);
    expect(audit.issues).toHaveLength(0);
    expect(issueSummary(audit)).toBe('0 modeled issues');
    expect(audit.outletLoads.map(load => load.percent.toFixed(1))).toEqual(['4.3', '80.0', '26.7']);
  });

  it('shows why the acoustic fix has to keep the fire-exit zone clear', () => {
    const layout = presetB();
    const lounge = layout.booths.find(booth => booth.id === 'sensory-lounge')!;

    // A straight four-cell move west meets the 4.0 m rule, but it parks the booth in the
    // North Fire Exit clear zone and raises a separate error.
    const moved = moveSolid(layout, 'sensory-lounge', lounge.x - 4, lounge.y);
    expect(moved).not.toBeNull();
    const audit = auditLayout(moved!);
    expect(audit.issues.map(issue => [issue.ruleCode, issue.targetIds])).toEqual([['EXIT_BLOCKED', ['north-exit']]]);
    expect(audit.issues[0].message).toBe('North Fire Exit has a solid in its clear zone.');
  });
});

describe('preset C - Blank Venue', () => {
  it('opens with zero modeled issues in an empty 15 x 10 m venue', () => {
    const layout = presetC();
    const audit = auditLayout(layout);

    expect(audit.issues).toHaveLength(0);
    expect(countsByRule(audit.issues)).toEqual({});
    expect(issueSummary(audit)).toBe('0 modeled issues');
    expect(layout.room.widthCells * layout.room.cellSizeMeters).toBe(15);
    expect(layout.room.heightCells * layout.room.cellSizeMeters).toBe(10);
    expect(layout.doors.map(door => door.kind)).toEqual(['entrance', 'fire_exit']);
    expect(layout.outlets).toHaveLength(2);
    expect(layout.booths).toHaveLength(0);
    expect(layout.appliances).toHaveLength(0);
    // The whole room is reachable from the single entrance.
    expect(reachableCellCount(audit)).toBe(layout.room.widthCells * layout.room.heightCells);
  });
});

describe('every built-in preset', () => {
  it('has a pinned initial finding set', () => {
    const expected: Record<string, { title: string; counts: Record<string, number>; summary: string }> = {
      A: {
        title: 'Gym Fair (3 Issues Demo)',
        counts: { UNREACHABLE_BOOTH: 1, PINCH_POINT: 1, BREAKER_OVERLOAD: 1 },
        summary: '3 modeled issues',
      },
      B: {
        title: 'Community Market Hall',
        counts: { ACOUSTIC_CONFLICT: 1 },
        summary: '1 modeled issue',
      },
      C: {
        title: 'Blank Venue',
        counts: {},
        summary: '0 modeled issues',
      },
    };

    expect(presets.map(preset => preset.id)).toEqual(['A', 'B', 'C']);
    for (const preset of presets) {
      const audit = auditLayout(preset.create());
      expect(countsByRule(audit.issues), preset.title).toEqual(expected[preset.id].counts);
      expect(issueSummary(audit), preset.title).toBe(expected[preset.id].summary);
    }
  });
});
