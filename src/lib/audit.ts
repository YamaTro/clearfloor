import { rotations, ruleCodes } from './types';
import type {
  AuditIssue, AuditResult, Booth, Cell, Door, Layout, LoadBand, Outlet, Rect, Room,
} from './types';

const clearance = 3;
const cordEps = 1e-6;
const neighbors: Cell[] = [{ x: 1, y: 0 }, { x: -1, y: 0 }, { x: 0, y: 1 }, { x: 0, y: -1 }];

export function cellKey(x: number, y: number): string {
  return `${x},${y}`;
}

export function rectCells(rect: Rect): Cell[] {
  const cells: Cell[] = [];
  for (let y = rect.y; y < rect.y + rect.heightCells; y++) {
    for (let x = rect.x; x < rect.x + rect.widthCells; x++) cells.push({ x, y });
  }
  return cells;
}

export function rectsOverlap(a: Rect, b: Rect): boolean {
  return a.x < b.x + b.widthCells && a.x + a.widthCells > b.x
    && a.y < b.y + b.heightCells && a.y + a.heightCells > b.y;
}

function rectContains(outer: Rect, inner: Rect): boolean {
  return inner.x >= outer.x && inner.y >= outer.y
    && inner.x + inner.widthCells <= outer.x + outer.widthCells
    && inner.y + inner.heightCells <= outer.y + outer.heightCells;
}

export function canPlace(layout: Layout, rect: Rect, ignoreId?: string): boolean {
  const { widthCells, heightCells } = layout.room;
  return [rect.x, rect.y, rect.widthCells, rect.heightCells].every(Number.isInteger)
    && rect.x >= 0 && rect.y >= 0 && rect.widthCells > 0 && rect.heightCells > 0
    && rect.x + rect.widthCells <= widthCells && rect.y + rect.heightCells <= heightCells
    && ![...layout.booths, ...layout.obstacles].some(solid => solid.id !== ignoreId && rectsOverlap(rect, solid));
}

export function loadBand(percent: number): LoadBand {
  if (percent <= 80) return 'green';
  if (percent <= 100) return 'amber';
  return 'red';
}

const maxShownLoadPercent = 999_999;

/**
 * Format a modeled load percentage for display. A ratio can overflow for extreme values, so it
 * is reported as over capacity instead of a meaningless number.
 */
export function formatLoadPercent(percent: number): string {
  if (!Number.isFinite(percent)) return 'over capacity';
  if (percent > maxShownLoadPercent) return `over ${maxShownLoadPercent}%`;
  return `${percent.toFixed(1)}%`;
}

export function doorClearZone(room: Room, door: Door): Rect {
  const horizontalDepth = Math.min(clearance, room.widthCells);
  const verticalDepth = Math.min(clearance, room.heightCells);
  switch (door.wall) {
    case 'N': return { x: door.offsetCells, y: 0, widthCells: door.widthCells, heightCells: verticalDepth };
    case 'S': return {
      x: door.offsetCells, y: room.heightCells - verticalDepth, widthCells: door.widthCells, heightCells: verticalDepth,
    };
    case 'W': return { x: 0, y: door.offsetCells, widthCells: horizontalDepth, heightCells: door.widthCells };
    case 'E': return {
      x: room.widthCells - horizontalDepth, y: door.offsetCells, widthCells: horizontalDepth, heightCells: door.widthCells,
    };
  }
}

/**
 * Whether a fire-exit clear zone is wide enough to hold the modeled 1.5 m wheelchair footprint.
 * A zone that is too narrow can never hold one, whatever the layout around it.
 */
export function exitZoneFitsFootprint(room: Room, door: Door): boolean {
  const zone = doorClearZone(room, door);
  return zone.widthCells >= clearance && zone.heightCells >= clearance;
}

/**
 * Whether the fire-exit opening itself is wide enough for the modeled footprint. A zone can
 * also fail to fit because the room is too shallow for the 3-cell deep zone, and the two
 * problems are fixed in different ways.
 */
export function exitOpeningFitsFootprint(door: Door): boolean {
  return door.widthCells >= clearance;
}

/**
 * Why a fire-exit clear zone cannot hold the modeled 1.5 m footprint. The opening can be
 * narrower than the footprint, or the room can be too shallow for the 3-cell deep zone.
 * The two read very differently to a venue manager, so the reason names the dimension.
 */
function tooNarrowReason(room: Room, door: Door): string {
  const zone = doorClearZone(room, door);
  // On a north or south wall the opening runs across the zone, so the zone is as wide as
  // the opening and 3 cells deep. On an east or west wall it is the other way round.
  const alongNorthSouth = door.wall === 'N' || door.wall === 'S';
  const openingCells = alongNorthSouth ? zone.widthCells : zone.heightCells;
  if (openingCells < clearance) {
    return `is ${(door.widthCells * room.cellSizeMeters).toFixed(1)} m wide, so no 1.5 m wheelchair footprint fits its clear zone`;
  }
  const depthCells = alongNorthSouth ? zone.heightCells : zone.widthCells;
  return `has a clear zone only ${(depthCells * room.cellSizeMeters).toFixed(1)} m deep, so no 1.5 m wheelchair footprint fits it`;
}

/**
 * Every cell covered by a booth or an obstacle, as a grid the size of the room.
 */
function solidGridOf(layout: Layout): Uint8Array {
  const { widthCells, heightCells } = layout.room;
  const grid = new Uint8Array(widthCells * heightCells);
  for (const solid of [...layout.booths, ...layout.obstacles]) {
    for (let y = solid.y; y < solid.y + solid.heightCells; y++) {
      for (let x = solid.x; x < solid.x + solid.widthCells; x++) {
        if (x >= 0 && y >= 0 && x < widthCells && y < heightCells) grid[y * widthCells + x] = 1;
      }
    }
  }
  return grid;
}

/**
 * Whether the modeled 3 x 3 footprint with its top-left corner at (x, y) holds no solid.
 */
function footprintIsClear(solidGrid: Uint8Array, widthCells: number, x: number, y: number): boolean {
  for (let dy = 0; dy < clearance; dy++) {
    const row = (y + dy) * widthCells + x;
    for (let dx = 0; dx < clearance; dx++) {
      if (solidGrid[row + dx]) return false;
    }
  }
  return true;
}

/**
 * Why the modeled wheelchair route cannot start from the venue's entrances. An entrance
 * whose clear zone is too narrow to hold the footprint, and one whose clear zone cannot
 * hold a clear footprint, both leave every booth unreachable, and the venue has to know
 * which one to fix. A null result means an entrance can start a route, whatever happens
 * further in.
 */
export function entranceRouteBlocker(layout: Layout): 'too-narrow' | 'blocked' | null {
  const entrances = layout.doors.filter(door => door.kind === 'entrance');
  if (!entrances.length) return null;
  const { widthCells, heightCells } = layout.room;
  const solidGrid = solidGridOf(layout);
  const footprintWidth = Math.max(0, widthCells - clearance + 1);
  const footprintHeight = Math.max(0, heightCells - clearance + 1);
  let tooNarrow = false;
  let blocked = false;
  for (const door of entrances) {
    const zone = doorClearZone(layout.room, door);
    if (zone.widthCells < clearance || zone.heightCells < clearance) {
      tooNarrow = true;
      continue;
    }
    // A route starts where the whole footprint fits inside the clear zone with no solid
    // inside it, which is the condition the route model seeds on. A wide entrance whose
    // zone holds one blocked column can still start a route, so it is not blocked.
    let starts = false;
    for (let y = zone.y; y + clearance <= zone.y + zone.heightCells && !starts; y++) {
      for (let x = zone.x; x + clearance <= zone.x + zone.widthCells; x++) {
        if (x < 0 || y < 0 || x >= footprintWidth || y >= footprintHeight) continue;
        if (!footprintIsClear(solidGrid, widthCells, x, y)) continue;
        starts = true;
        break;
      }
    }
    if (starts) return null;
    blocked = true;
  }
  if (tooNarrow) return 'too-narrow';
  return blocked ? 'blocked' : null;
}

export function outletPoint(room: Room, outlet: Outlet): Cell {
  const offset = outlet.offsetCells + 0.5;
  switch (outlet.wall) {
    case 'N': return { x: offset, y: 0 };
    case 'S': return { x: offset, y: room.heightCells };
    case 'W': return { x: 0, y: offset };
    case 'E': return { x: room.widthCells, y: offset };
  }
}

function boothFront(booth: Booth): Cell[] {
  const { x, y, widthCells, heightCells, rotationDeg } = booth;
  // A layout that never went through validateLayout can carry a rotation the model does not
  // know. Treating it as the unrotated front keeps the audit running instead of throwing.
  const rotation = rotations.includes(rotationDeg) ? rotationDeg : 0;
  switch (rotation) {
    case 0: return rectCells({ x, y: y + heightCells, widthCells, heightCells: 1 });
    case 90: return rectCells({ x: x + widthCells, y, widthCells: 1, heightCells });
    case 180: return rectCells({ x, y: y - 1, widthCells, heightCells: 1 });
    case 270: return rectCells({ x: x - 1, y, widthCells: 1, heightCells });
  }
}

function wheelchairReach(layout: Layout, solidGrid: Uint8Array) {
  const { widthCells, heightCells } = layout.room;
  const entranceZones = layout.doors
    .filter(door => door.kind === 'entrance')
    .map(door => doorClearZone(layout.room, door));
  const reachGrid = new Uint8Array(widthCells * heightCells);
  const footprintWidth = Math.max(0, widthCells - clearance + 1);
  const footprintHeight = Math.max(0, heightCells - clearance + 1);
  const visited = new Uint8Array(footprintWidth * footprintHeight);
  if (!entranceZones.length || footprintWidth === 0 || footprintHeight === 0) {
    return { reachGrid, visited, footprintWidth, footprintHeight };
  }

  const passable = new Uint8Array(footprintWidth * footprintHeight);
  const queue = new Int32Array(footprintWidth * footprintHeight);
  let tail = 0;

  for (let y = 0; y < footprintHeight; y++) {
    for (let x = 0; x < footprintWidth; x++) {
      if (!footprintIsClear(solidGrid, widthCells, x, y)) continue;
      const index = y * footprintWidth + x;
      const footprint = { x, y, widthCells: clearance, heightCells: clearance };
      // Seed only complete 3x3 footprints contained inside an entrance clear zone.
      if (entranceZones.some(zone => rectContains(zone, footprint))) {
        visited[index] = 1;
        queue[tail++] = index;
      } else {
        passable[index] = 1;
      }
    }
  }

  // Queue entries identify complete footprints. Clear each candidate when enqueued.
  for (let head = 0; head < tail; head++) {
    const index = queue[head];
    const x = index % footprintWidth;
    const y = (index - x) / footprintWidth;
    for (let dy = 0; dy < clearance; dy++) {
      const row = (y + dy) * widthCells + x;
      for (let dx = 0; dx < clearance; dx++) reachGrid[row + dx] = 1;
    }
    for (const step of neighbors) {
      const nextX = x + step.x;
      const nextY = y + step.y;
      if (nextX < 0 || nextY < 0 || nextX >= footprintWidth || nextY >= footprintHeight) continue;
      const next = nextY * footprintWidth + nextX;
      if (!passable[next]) continue;
      passable[next] = 0;
      visited[next] = 1;
      queue[tail++] = next;
    }
  }
  return { reachGrid, visited, footprintWidth, footprintHeight };
}

/**
 * A pinch is only possible when two solids leave a 1- or 2-cell gap along one axis and still
 * overlap along the other one. Testing that first keeps the pairwise scan cheap on dense
 * layouts without changing which pairs are reported.
 */
function canPinch(a: Rect, b: Rect): boolean {
  const gapX = Math.max(a.x - (b.x + b.widthCells), b.x - (a.x + a.widthCells));
  const gapY = Math.max(a.y - (b.y + b.heightCells), b.y - (a.y + a.heightCells));
  const overlapsY = a.y < b.y + b.heightCells && b.y < a.y + a.heightCells;
  const overlapsX = a.x < b.x + b.widthCells && b.x < a.x + a.widthCells;
  return (gapX === 1 || gapX === 2 ? overlapsY : false)
    || (gapY === 1 || gapY === 2 ? overlapsX : false);
}

function gapBetween(a: Rect, b: Rect, axis: 'x' | 'y', isOpen: (x: number, y: number) => boolean) {
  const across = axis === 'x' ? 'y' : 'x';
  const gapDimension = axis === 'x' ? 'widthCells' : 'heightCells';
  const runDimension = axis === 'x' ? 'heightCells' : 'widthCells';
  const [first, second] = a[axis] <= b[axis] ? [a, b] : [b, a];
  const gapStart = first[axis] + first[gapDimension];
  const gap = second[axis] - gapStart;
  const runStart = Math.max(a[across], b[across]);
  const runEnd = Math.min(a[across] + a[runDimension], b[across] + b[runDimension]);
  if (gap < 1 || gap > 2 || runStart >= runEnd) return null;

  let openBefore = false;
  let openAfter = false;
  for (let position = gapStart; position < second[axis]; position++) {
    openBefore ||= axis === 'x' ? isOpen(position, runStart - 1) : isOpen(runStart - 1, position);
    openAfter ||= axis === 'x' ? isOpen(position, runEnd) : isOpen(runEnd, position);
  }
  if (!openBefore || !openAfter) return null;
  const cells = rectCells(axis === 'x'
    ? { x: gapStart, y: runStart, widthCells: gap, heightCells: runEnd - runStart }
    : { x: runStart, y: gapStart, widthCells: runEnd - runStart, heightCells: gap });
  if (!cells.every(cell => isOpen(cell.x, cell.y))) return null;
  return { gap, cells };
}

function segmentIntersectsCell(x0: number, y0: number, dx: number, dy: number, cx: number, cy: number): boolean {
  let tMin = 0;
  let tMax = 1;
  if (Math.abs(dx) < 1e-12) {
    if (x0 <= cx + cordEps || x0 >= cx + 1 - cordEps) return false;
  } else {
    const t1 = (cx - x0) / dx;
    const t2 = (cx + 1 - x0) / dx;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  if (Math.abs(dy) < 1e-12) {
    if (y0 <= cy + cordEps || y0 >= cy + 1 - cordEps) return false;
  } else {
    const t1 = (cy - y0) / dy;
    const t2 = (cy + 1 - y0) / dy;
    tMin = Math.max(tMin, Math.min(t1, t2));
    tMax = Math.min(tMax, Math.max(t1, t2));
  }
  return tMax - tMin > cordEps;
}

function cordCrossing(room: Room, booth: Booth, end: Cell, reachGrid: Uint8Array): Cell[] {
  const startX = booth.x + booth.widthCells / 2;
  const startY = booth.y + booth.heightCells / 2;
  const dx = end.x - startX;
  const dy = end.y - startY;
  const minX = Math.max(0, Math.floor(Math.min(startX, end.x)));
  const maxX = Math.min(room.widthCells - 1, Math.floor(Math.max(startX, end.x)));
  const minY = Math.max(0, Math.floor(Math.min(startY, end.y)));
  const maxY = Math.min(room.heightCells - 1, Math.floor(Math.max(startY, end.y)));
  const crossed: Cell[] = [];
  for (let y = minY; y <= maxY; y++) {
    const row = y * room.widthCells;
    for (let x = minX; x <= maxX; x++) {
      // Reachable cells are open by construction; require strict interior intersection.
      if (reachGrid[row + x] && segmentIntersectsCell(startX, startY, dx, dy, x, y)) {
        crossed.push({ x, y });
      }
    }
  }
  return crossed;
}

const compare = (a: string, b: string) => a < b ? -1 : Number(a > b);

/**
 * Escape the ':' and '%' characters of an imported id so joined issue ids stay unambiguous.
 * Percent-encoding is avoided here because it throws on lone surrogates.
 */
function encodeIssueIdPart(part: string): string {
  return part.replaceAll('%', '%25').replaceAll(':', '%3A');
}

export function auditLayout(layout: Layout): AuditResult {
  const { room, booths, obstacles, doors, outlets, appliances } = layout;
  const { widthCells, heightCells } = room;
  const solids = [
    ...booths,
    ...obstacles.map(obstacle => ({ ...obstacle, name: obstacle.label })),
  ].sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));
  const solidGrid = solidGridOf(layout);
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < widthCells && y < heightCells;
  const isOpen = (x: number, y: number) => inBounds(x, y) && solidGrid[y * widthCells + x] === 0;
  const { reachGrid, visited, footprintWidth, footprintHeight } = wheelchairReach(layout, solidGrid);
  const issues: AuditIssue[] = [];
  const addIssue = (ruleCode: AuditIssue['ruleCode'], severity: AuditIssue['severity'], title: string,
    message: string, targetIds: string[], cells: Cell[] = []) => {
    // Imported ids may contain the ':' separator, so escape each part. That keeps every issue
    // id unique, and the id is used as the React key of the issue list.
    const id = [ruleCode, ...targetIds].map(encodeIssueIdPart).join(':');
    issues.push({ id, ruleCode, severity, title, message, targetIds, cells });
  };

  for (const booth of booths) {
    const front = boothFront(booth);
    const reached = front.filter(cell => inBounds(cell.x, cell.y) && reachGrid[cell.y * widthCells + cell.x] === 1).length;
    if (reached < Math.min(2, front.length)) {
      addIssue('UNREACHABLE_BOOTH', 'error', 'Booth is unreachable',
        `${booth.name} needs a 1.5 m clear route from an entrance to its front edge.`,
        [booth.id], front.filter(cell => inBounds(cell.x, cell.y)));
    }
  }

  for (const [index, first] of solids.entries()) {
    for (let next = index + 1; next < solids.length; next++) {
      const second = solids[next];
      if (!canPinch(first, second)) continue;
      const pinch = gapBetween(first, second, 'x', isOpen) ?? gapBetween(first, second, 'y', isOpen);
      if (!pinch) continue;
      addIssue('PINCH_POINT', 'warning', 'Narrow aisle',
        `The gap between ${first.name} and ${second.name} is ${(pinch.gap * room.cellSizeMeters).toFixed(1)} m wide.`,
        [first.id, second.id], pinch.cells);
    }
  }

  const zoneReached = (zone: Rect): boolean => {
    if (zone.widthCells < clearance || zone.heightCells < clearance) return false;
    for (let y = zone.y; y <= zone.y + zone.heightCells - clearance; y++) {
      for (let x = zone.x; x <= zone.x + zone.widthCells - clearance; x++) {
        if (x >= 0 && y >= 0 && x < footprintWidth && y < footprintHeight && visited[y * footprintWidth + x]) {
          return true;
        }
      }
    }
    return false;
  };

  for (const door of doors) {
    if (door.kind !== 'fire_exit') continue;
    const zone = doorClearZone(room, door);
    // A clear zone that runs past the room wall has cells outside the plan. Only a cell
    // inside the room can hold a solid, and only those cells are drawn on the plan.
    const cells = rectCells(zone).filter(cell => inBounds(cell.x, cell.y));
    const occupied = cells.some(cell => !isOpen(cell.x, cell.y));
    // A clear zone narrower than the modeled 1.5 m footprint can never hold one, so that exit is
    // reported as too narrow instead of as blocked or unreachable.
    const tooNarrow = !exitZoneFitsFootprint(room, door);
    if (occupied || tooNarrow || !zoneReached(zone)) {
      const reason = occupied
        ? 'has a solid in its clear zone'
        : tooNarrow
          ? tooNarrowReason(room, door)
          : 'has no reachable wheelchair footprint in its clear zone';
      const title = tooNarrow && !occupied ? 'Fire exit is too narrow' : 'Fire exit is blocked';
      addIssue('EXIT_BLOCKED', 'error', title, `${door.label} ${reason}.`, [door.id], cells);
    }
  }

  const boothById = new Map(booths.map(booth => [booth.id, booth]));
  const outletById = new Map(outlets.map(outlet => [outlet.id, outlet]));
  const wattsByOutlet = new Map<string, number>();
  for (const appliance of appliances) {
    wattsByOutlet.set(appliance.outletId, (wattsByOutlet.get(appliance.outletId) ?? 0) + appliance.watts);
    const booth = boothById.get(appliance.boothId);
    const outlet = outletById.get(appliance.outletId);
    if (!booth || !outlet) continue;
    const cells = cordCrossing(room, booth, outletPoint(room, outlet), reachGrid);
    if (cells.length) {
      addIssue('CORD_CROSSING', 'warning', 'Power cord crosses a route',
        `${booth.name}’s ${appliance.applianceName} cord to ${outlet.label} crosses reachable floor space.`,
        [booth.id, outlet.id, appliance.id], cells);
    }
  }

  const outletLoads = outlets.map(outlet => {
    const loadWatts = wattsByOutlet.get(outlet.id) ?? 0;
    const limitWatts = room.voltage * (outlet.breakerAmps ?? room.defaultBreakerAmps);
    // A ratio can overflow for extreme values, so keep the percentage finite or explicitly over
    // capacity instead of letting NaN or Infinity reach the scoreboard.
    const percent = limitWatts > 0 ? (loadWatts / limitWatts) * 100 : loadWatts > 0 ? Number.POSITIVE_INFINITY : 0;
    if (loadWatts > limitWatts) {
      addIssue('BREAKER_OVERLOAD', 'error', 'Breaker overloaded',
        `${outlet.label} draws ${loadWatts} W / ${limitWatts} W (${formatLoadPercent(percent)}).`, [outlet.id]);
    }
    return { outletId: outlet.id, loadWatts, limitWatts, percent, band: loadBand(percent) };
  });

  const quietBooths = booths.filter(booth => booth.category === 'Quiet/Sensory');
  for (const stage of booths.filter(booth => booth.category === 'Stage/Loud')) {
    for (const quiet of quietBooths) {
      const dx = Math.max(0, stage.x - (quiet.x + quiet.widthCells), quiet.x - (stage.x + stage.widthCells));
      const dy = Math.max(0, stage.y - (quiet.y + quiet.heightCells), quiet.y - (stage.y + stage.heightCells));
      const distance = Math.hypot(dx, dy) * room.cellSizeMeters;
      if (distance < 4) {
        addIssue('ACOUSTIC_CONFLICT', 'warning', 'Loud and quiet booths are close',
          `${stage.name} and ${quiet.name} are ${distance.toFixed(1)} m apart. Allow at least 4.0 m.`,
          [stage.id, quiet.id]);
      }
    }
  }

  const names = new Map<string, string>();
  for (const solid of solids) names.set(solid.id, solid.name);
  for (const item of [...doors, ...outlets]) names.set(item.id, item.label);
  for (const appliance of appliances) names.set(appliance.id, appliance.applianceName);
  issues.sort((a, b) => {
    const ruleOrder = ruleCodes.indexOf(a.ruleCode) - ruleCodes.indexOf(b.ruleCode);
    if (ruleOrder) return ruleOrder;
    for (const [index, id] of a.targetIds.entries()) {
      const otherId = b.targetIds[index] ?? '';
      const order = compare(names.get(id) ?? id, names.get(otherId) ?? otherId) || compare(id, otherId);
      if (order) return order;
    }
    return compare(a.id, b.id);
  });

  return { issues, reachableCells: reachGrid, outletLoads };
}

/**
 * Whether the modeled 1.5 m wheelchair route reaches a cell. The reach grid holds one
 * byte per room cell, so this is an index lookup instead of a string key search.
 */
export function isReachable(layout: Layout, audit: AuditResult, x: number, y: number): boolean {
  const { widthCells, heightCells } = layout.room;
  if (x < 0 || y < 0 || x >= widthCells || y >= heightCells) return false;
  return audit.reachableCells[y * widthCells + x] === 1;
}

/** How many cells the modeled wheelchair route reaches. */
export function reachableCellCount(audit: AuditResult): number {
  let count = 0;
  for (const cell of audit.reachableCells) if (cell === 1) count += 1;
  return count;
}
