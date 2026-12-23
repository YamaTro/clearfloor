import type { AuditResult, Layout } from './types';

export interface PacketChecklistItem {
  id: string;
  label: string;
  hint: string;
}

/**
 * Manual checks a venue manager has to make on site. ClearFloor models the layout
 * only, so these stay on the printed packet as an unticked list for the venue to
 * complete, not as results the app can claim.
 */
export const venueChecklist: readonly PacketChecklistItem[] = [
  {
    id: 'aisle-widths',
    label: 'Walk the main aisles and confirm they are at least 1.5 m wide',
    hint: 'The plan models a 1.5 m route on a 0.5 m grid. Measure on site.',
  },
  {
    id: 'exit-clear-zones',
    label: 'Confirm every fire exit and its 1.5 m deep clear zone is kept empty',
    hint: 'Check the zone inside each exit with the actual door swing and any venue fixtures.',
  },
  {
    id: 'entrance-route',
    label: 'Confirm the entrance route reaches the booths that need access',
    hint: 'The wheelchair overlay starts at the entrance clear zones.',
  },
  {
    id: 'exit-widths',
    label: 'Check exit and entrance widths against the venue requirements',
    hint: 'ClearFloor records the widths you entered; it does not know the venue rules.',
  },
  {
    id: 'outlet-circuits',
    label: 'Confirm outlet circuits and shared circuits with venue staff',
    hint: 'The load table uses voltage and breaker amps you entered.',
  },
  {
    id: 'power-routing',
    label: 'Agree power drops, cable routing and load-in with the venue',
    hint: 'Cords are drawn as straight lines in the model.',
  },
  {
    id: 'quiet-zone',
    label: 'Check the quiet zone is usable from the loud areas on site',
    hint: 'The model flags loud and quiet booths closer than 4.0 m.',
  },
  {
    id: 'venue-requirements',
    label: 'Check the plan against the venue and organiser requirements before doors open',
    hint: 'Occupancy, crowd flow, signage, first aid and permits are not modeled.',
  },
];

/** What the modeled checks assume about the room. */
export const modelAssumptions: readonly string[] = [
  'The floor is a 0.5 m grid, and booths, obstacles, doors and outlets sit on whole cells.',
  'Booths and obstacles are axis-aligned rectangles, and cords are drawn as straight lines.',
  'A wheelchair route is a clear 1.5 m × 1.5 m footprint (3 × 3 cells) with no solids inside it.',
  'Loud and quiet distances are measured edge to edge in an open hall, without wall or crowd absorption.',
  'Outlet capacity is modeled as voltage × breaker amps. The default breaker is a planning placeholder, not a verified rating.',
];

/** What this packet does not establish. */
export const modelLimits: readonly string[] = [
  'This packet is a planning aid. It is not a code-compliance check, a permit, or a safety sign-off.',
  'Actual venue geometry, occupant load, crowd flow, fire ratings and staffing are not modeled.',
  'Circuits shared behind the wall are not known, so the outlet table is per outlet only.',
  'Confirm the plan with venue staff and the relevant local authority before the event.',
];

export interface PacketFixtureRow {
  id: string;
  kind: 'Door' | 'Fixed fixture';
  label: string;
  location: string;
  size: string;
  note: string;
}

function issueNote(audit: AuditResult, targetId: string, fallback: string): string {
  const issue = audit.issues.find(item => item.targetIds.includes(targetId));
  return issue ? 'Modeled issue: ' + issue.title : fallback;
}

/**
 * Doors and fixed fixtures a venue manager needs to find on site. Obstacles are
 * fixed room features, so they are listed even when they raise no modeled issue.
 */
export function packetFixtureRows(layout: Layout, audit: AuditResult): PacketFixtureRow[] {
  const step = layout.room.cellSizeMeters;
  const rows: PacketFixtureRow[] = layout.doors.map(door => ({
    id: door.id,
    kind: 'Door',
    label: door.label,
    location: door.wall + ' wall (' + (door.offsetCells * step).toFixed(1) + ' m)',
    size: (door.widthCells * step).toFixed(1) + ' m wide',
    note: issueNote(audit, door.id, door.kind === 'fire_exit'
      ? 'Modeled clear zone is open and reachable'
      : 'Wheelchair routes start at this entrance'),
  }));
  for (const obstacle of layout.obstacles) {
    rows.push({
      id: obstacle.id,
      kind: 'Fixed fixture',
      label: obstacle.label,
      location: (obstacle.x * step).toFixed(1) + ', ' + (obstacle.y * step).toFixed(1) + ' m',
      size: (obstacle.widthCells * step).toFixed(1) + ' × ' + (obstacle.heightCells * step).toFixed(1) + ' m',
      note: issueNote(audit, obstacle.id, 'Fixed in the plan'),
    });
  }
  return rows;
}

/** The issue count phrase used by the editor badge, the scoreboard and the packet. */
export function issueSummary(audit: AuditResult): string {
  return audit.issues.length + ' modeled ' + (audit.issues.length === 1 ? 'issue' : 'issues');
}
