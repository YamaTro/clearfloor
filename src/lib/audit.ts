import { ruleCodes } from './types';
import type {
  AuditIssue, AuditResult, Booth, Cell, Door, Layout, LoadBand, Outlet, Rect, Room,
} from './types';

const clearance = 3;
const cordStep = 0.05;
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
  switch (rotationDeg) {
    case 0: return rectCells({ x, y: y + heightCells, widthCells, heightCells: 1 });
    case 90: return rectCells({ x: x + widthCells, y, widthCells: 1, heightCells });
    case 180: return rectCells({ x, y: y - 1, widthCells, heightCells: 1 });
    case 270: return rectCells({ x: x - 1, y, widthCells: 1, heightCells });
  }
}

function wheelchairReach(layout: Layout, isOpen: (x: number, y: number) => boolean): Set<string> {
  const { widthCells, heightCells } = layout.room;
  const entranceZones = layout.doors
    .filter(door => door.kind === 'entrance')
    .map(door => doorClearZone(layout.room, door));
  const reachable = new Set<string>();
  if (!entranceZones.length || widthCells < clearance || heightCells < clearance) return reachable;

  const footprintWidth = widthCells - clearance + 1;
  const footprintHeight = heightCells - clearance + 1;
  const passable = new Uint8Array(footprintWidth * footprintHeight);
  const queue: number[] = [];

  for (let y = 0; y < footprintHeight; y++) {
    for (let x = 0; x < footprintWidth; x++) {
      const footprint = { x, y, widthCells: clearance, heightCells: clearance };
      if (!rectCells(footprint).every(cell => isOpen(cell.x, cell.y))) continue;
      const index = y * footprintWidth + x;
      if (entranceZones.some(zone => rectsOverlap(footprint, zone))) {
        queue.push(index);
      } else {
        passable[index] = 1;
      }
    }
  }

  // Queue entries identify complete footprints. Clear each candidate when enqueued.
  for (let head = 0; head < queue.length; head++) {
    const x = queue[head] % footprintWidth;
    const y = Math.floor(queue[head] / footprintWidth);
    for (const cell of rectCells({ x, y, widthCells: clearance, heightCells: clearance })) {
      reachable.add(cellKey(cell.x, cell.y));
    }
    for (const step of neighbors) {
      const nextX = x + step.x;
      const nextY = y + step.y;
      if (nextX < 0 || nextY < 0 || nextX >= footprintWidth || nextY >= footprintHeight) continue;
      const next = nextY * footprintWidth + nextX;
      if (!passable[next]) continue;
      passable[next] = 0;
      queue.push(next);
    }
  }
  return reachable;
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
  return { gap, cells };
}

function cordCrossing(booth: Booth, end: Cell, reachable: Set<string>): Cell[] {
  const startX = booth.x + booth.widthCells / 2;
  const startY = booth.y + booth.heightCells / 2;
  const dx = end.x - startX;
  const dy = end.y - startY;
  const steps = Math.ceil(Math.hypot(dx, dy) / cordStep);
  const crossed = new Map<string, Cell>();
  for (let step = 0; step <= steps; step++) {
    const fraction = step / steps;
    const x = Math.floor(startX + dx * fraction);
    const y = Math.floor(startY + dy * fraction);
    const key = cellKey(x, y);
    // Reachable cells are open by construction.
    if (reachable.has(key)) crossed.set(key, { x, y });
  }
  return [...crossed.values()];
}

const compare = (a: string, b: string) => a < b ? -1 : Number(a > b);

export function auditLayout(layout: Layout): AuditResult {
  const { room, booths, obstacles, doors, outlets, appliances } = layout;
  const solids = [
    ...booths,
    ...obstacles.map(obstacle => ({ ...obstacle, name: obstacle.label })),
  ].sort((a, b) => compare(a.name, b.name) || compare(a.id, b.id));
  const solidCells = new Set(solids.flatMap(rectCells).map(cell => cellKey(cell.x, cell.y)));
  const inBounds = (x: number, y: number) => x >= 0 && y >= 0 && x < room.widthCells && y < room.heightCells;
  const isOpen = (x: number, y: number) => inBounds(x, y) && !solidCells.has(cellKey(x, y));
  const reachableCells = wheelchairReach(layout, isOpen);
  const issues: AuditIssue[] = [];
  const addIssue = (ruleCode: AuditIssue['ruleCode'], severity: AuditIssue['severity'], title: string,
    message: string, targetIds: string[], cells: Cell[] = []) => {
    issues.push({ id: [ruleCode, ...targetIds].join(':'), ruleCode, severity, title, message, targetIds, cells });
  };

  for (const booth of booths) {
    const front = boothFront(booth);
    const reached = front.filter(cell => reachableCells.has(cellKey(cell.x, cell.y))).length;
    if (reached < Math.min(2, front.length)) {
      addIssue('UNREACHABLE_BOOTH', 'error', 'Booth is unreachable',
        `${booth.name} needs a 1.5 m clear route from an entrance to its front edge.`,
        [booth.id], front.filter(cell => inBounds(cell.x, cell.y)));
    }
  }

  for (const [index, first] of solids.entries()) {
    for (let next = index + 1; next < solids.length; next++) {
      const second = solids[next];
      const pinch = gapBetween(first, second, 'x', isOpen) ?? gapBetween(first, second, 'y', isOpen);
      if (!pinch) continue;
      addIssue('PINCH_POINT', 'warning', 'Narrow aisle',
        `The gap between ${first.name} and ${second.name} is ${(pinch.gap * room.cellSizeMeters).toFixed(1)} m wide.`,
        [first.id, second.id], pinch.cells);
    }
  }

  for (const door of doors) {
    if (door.kind !== 'fire_exit') continue;
    const cells = rectCells(doorClearZone(room, door));
    const occupied = cells.some(cell => !isOpen(cell.x, cell.y));
    if (occupied || !cells.some(cell => reachableCells.has(cellKey(cell.x, cell.y)))) {
      const reason = occupied ? 'has a solid in its clear zone' : 'has no reachable wheelchair footprint in its clear zone';
      addIssue('EXIT_BLOCKED', 'error', 'Fire exit is blocked', `${door.label} ${reason}.`, [door.id], cells);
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
    const cells = cordCrossing(booth, outletPoint(room, outlet), reachableCells);
    if (cells.length) {
      addIssue('CORD_CROSSING', 'warning', 'Power cord crosses a route',
        `${booth.name}’s ${appliance.applianceName} cord to ${outlet.label} crosses reachable floor space.`,
        [booth.id, outlet.id, appliance.id], cells);
    }
  }

  const outletLoads = outlets.map(outlet => {
    const loadWatts = wattsByOutlet.get(outlet.id) ?? 0;
    const limitWatts = room.voltage * (outlet.breakerAmps ?? room.defaultBreakerAmps);
    const percent = (loadWatts / limitWatts) * 100;
    if (loadWatts > limitWatts) {
      addIssue('BREAKER_OVERLOAD', 'error', 'Breaker overloaded',
        `${outlet.label} draws ${loadWatts} W / ${limitWatts} W (${percent.toFixed(1)}%).`, [outlet.id]);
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

  return { issues, reachableCells, outletLoads };
}
