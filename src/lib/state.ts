import { canPlace, rectsOverlap } from './audit';
import { categories, rotations, voltages, walls } from './types';
import type { Appliance, Booth, Cell, Door, Layout, Obstacle, Outlet, Rect, Room, Wall } from './types';

export { canPlace, rectsOverlap };

export type Solid = Booth | Obstacle;

export const maxHashPayloadLength = 32 * 1024;
/** The fragment prefix a share link uses. */
export const hashPrefix = '#l=';
export const minRoomWidthCells = 16;
export const maxRoomWidthCells = 60;
export const minRoomHeightCells = 12;
export const maxRoomHeightCells = 40;
export const historyLimit = 50;
// Limits for an imported layout. A share link is already capped at maxHashPayloadLength,
// but a picked JSON file is not, so the validator needs its own bounds: they keep the
// pairwise overlap check in validateLayout and the render of an imported layout bounded.
export const maxImportedBooths = 500;
export const maxImportedObstacles = 500;
export const maxImportedDoors = 200;
export const maxImportedOutlets = 500;
export const maxImportedAppliances = 2000;
// An imported name is drawn on the plan and repeated in the print packet, so it stays
// short enough to render without building a large intermediate list of label lines.
export const maxImportedLabelLength = 120;
// The venue title is drawn as the plan heading and again as the print packet title, so it
// is held to the same length as an imported item name.
export const maxImportedTitleLength = 120;
// The preset id names the venue in the header control, so it stays short too.
export const maxImportedPresetIdLength = 64;
// An item id is used as a React key and is embedded in every issue id that names the item,
// so an imported id stays short.
export const maxImportedIdLength = 64;
// A JSON import reads the whole file into memory, so an oversized file is refused before
// it is read.
export const maxImportFileBytes = 2 * 1024 * 1024;
// Modeled electrical limits. They keep every accepted layout's load percentage finite and
// readable, so an imported layout can never show a meaningless overload figure.
export const maxApplianceWatts = 100_000;
export const minBreakerAmps = 1;
export const maxBreakerAmps = 1_000;
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

export function isValidBreakerAmps(value: unknown): value is number {
  return isNumber(value) && value >= minBreakerAmps && value <= maxBreakerAmps;
}

function isRoom(value: unknown): value is Room {
  // An imported room must stay inside the range the room controls allow, so every
  // accepted layout can still be resized by the editor.
  return isRecord(value)
    && isInteger(value.widthCells, minRoomWidthCells) && value.widthCells <= maxRoomWidthCells
    && isInteger(value.heightCells, minRoomHeightCells) && value.heightCells <= maxRoomHeightCells
    && value.cellSizeMeters === 0.5
    && voltages.some(voltage => voltage === value.voltage) && isValidBreakerAmps(value.defaultBreakerAmps);
}

function isRect(value: Record<string, unknown>, room: Room): value is Record<string, unknown> & Rect {
  return isInteger(value.x, 0) && isInteger(value.y, 0)
    && isInteger(value.widthCells, 1) && isInteger(value.heightCells, 1)
    && value.x + value.widthCells <= room.widthCells && value.y + value.heightCells <= room.heightCells;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxImportedIdLength;
}

/**
 * The venue title. It is drawn on the plan and in the print packet, so it is bounded like
 * an imported item name, and it cannot be empty because the plan heading would be blank.
 */
function isTitle(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxImportedTitleLength;
}

/** The preset id, which names the venue in the header preset control. */
function isPresetId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0 && value.length <= maxImportedPresetIdLength;
}

/**
 * A name or label that the editor can draw on the plan and print. The in-app rename
 * field stops at 40 characters; an imported value is allowed more room but stays bounded.
 */
function isLabel(value: unknown): value is string {
  return typeof value === 'string' && value.length <= maxImportedLabelLength;
}

function isBooth(value: unknown, room: Room): value is Booth {
  return isRecord(value) && isId(value.id) && isRect(value, room) && isLabel(value.name)
    && categories.some(category => category === value.category)
    && rotations.some(rotation => rotation === value.rotationDeg);
}

function isObstacle(value: unknown, room: Room): value is Obstacle {
  return isRecord(value) && isId(value.id) && isRect(value, room) && isLabel(value.label);
}

function wallLength(room: Room, wall: Wall): number {
  return wall === 'N' || wall === 'S' ? room.widthCells : room.heightCells;
}

export function doorsOverlap(
  a: Pick<Door, 'wall' | 'offsetCells' | 'widthCells'>,
  b: Pick<Door, 'wall' | 'offsetCells' | 'widthCells'>,
): boolean {
  return a.wall === b.wall
    && a.offsetCells < b.offsetCells + b.widthCells
    && a.offsetCells + a.widthCells > b.offsetCells;
}

export function clampDoorOffset(room: Room, wall: Wall, widthCells: number, offsetCells: number): number | null {
  const maxOffset = wallLength(room, wall) - widthCells - 1;
  if (!Number.isInteger(widthCells) || widthCells < 1 || maxOffset < 1 || Number.isNaN(offsetCells)) return null;
  return Math.max(1, Math.min(Math.round(offsetCells), maxOffset));
}

export function canPlaceDoor(
  layout: Layout,
  door: Pick<Door, 'wall' | 'offsetCells' | 'widthCells'>,
  ignoreId?: string,
): boolean {
  const len = wallLength(layout.room, door.wall);
  return Number.isInteger(door.offsetCells) && Number.isInteger(door.widthCells)
    && door.widthCells >= 1 && door.offsetCells >= 1 && door.offsetCells + door.widthCells <= len - 1
    && !layout.doors.some(other => other.id !== ignoreId && doorsOverlap(door, other));
}

function isDoor(value: unknown, room: Room): value is Door {
  if (!isRecord(value)) return false;
  const wall = walls.find(wall => wall === value.wall);
  return wall !== undefined && isId(value.id) && isLabel(value.label)
    && (value.kind === 'entrance' || value.kind === 'fire_exit') && isInteger(value.offsetCells, 1)
    && isInteger(value.widthCells, 1) && value.offsetCells + value.widthCells <= wallLength(room, wall) - 1;
}

function isOutlet(value: unknown, room: Room): value is Outlet {
  if (!isRecord(value)) return false;
  const wall = walls.find(wall => wall === value.wall);
  return wall !== undefined && isId(value.id) && isLabel(value.label)
    && isInteger(value.offsetCells, 0) && value.offsetCells < wallLength(room, wall)
    && (value.breakerAmps === null || isValidBreakerAmps(value.breakerAmps));
}

function isAppliance(value: unknown, boothIds: Set<string>, outletIds: Set<string>): value is Appliance {
  return isRecord(value) && isId(value.id) && isId(value.boothId) && isId(value.outletId)
    && boothIds.has(value.boothId) && outletIds.has(value.outletId)
    && isLabel(value.applianceName)
    && isNumber(value.watts) && value.watts >= 0 && value.watts <= maxApplianceWatts;
}

export function validateLayout(value: unknown): Layout | null {
  if (!isRecord(value)) return null;
  const { schemaVersion, title, presetId, room, booths, obstacles, doors, outlets, appliances } = value;
  if (schemaVersion !== 1 || !isTitle(title) || !isPresetId(presetId) || !isRoom(room)) return null;
  // The item counts are checked before any item is inspected, so an oversized payload is
  // refused without running the pairwise checks below over it.
  if (!Array.isArray(booths) || booths.length > maxImportedBooths
    || !Array.isArray(obstacles) || obstacles.length > maxImportedObstacles
    || !Array.isArray(doors) || doors.length > maxImportedDoors
    || !Array.isArray(outlets) || outlets.length > maxImportedOutlets
    || !Array.isArray(appliances) || appliances.length > maxImportedAppliances) return null;
  if (!booths.every(item => isBooth(item, room))
    || !obstacles.every(item => isObstacle(item, room))
    || !doors.every(item => isDoor(item, room))
    || !outlets.every(item => isOutlet(item, room))) return null;

  const boothIds = new Set(booths.map(booth => booth.id));
  const outletIds = new Set(outlets.map(outlet => outlet.id));
  if (!appliances.every(item => isAppliance(item, boothIds, outletIds))) return null;
  const ids = [...booths, ...obstacles, ...doors, ...outlets, ...appliances].map(item => item.id);
  if (new Set(ids).size !== ids.length) return null;

  const solids = [...booths, ...obstacles];
  for (let i = 0; i < solids.length; i++) {
    for (let j = i + 1; j < solids.length; j++) {
      if (rectsOverlap(solids[i], solids[j])) return null;
    }
  }
  for (let i = 0; i < doors.length; i++) {
    for (let j = i + 1; j < doors.length; j++) {
      if (doorsOverlap(doors[i], doors[j])) return null;
    }
  }

  return { schemaVersion, title, presetId, room, booths, obstacles, doors, outlets, appliances };
}

export function exportLayoutToJson(layout: Layout): string {
  return JSON.stringify(layout, null, 2);
}

export function importLayoutFromJson(json: string): Layout | null {
  try {
    return validateLayout(JSON.parse(json));
  } catch {
    return null;
  }
}

export type LayoutImportResult =
  | { ok: true; layout: Layout }
  | { ok: false; error: string };

/**
 * Read a layout from a picked JSON file. The size is checked before the file is read, so
 * an oversized file is refused instead of being loaded into memory.
 */
export async function importLayoutFile(file: File): Promise<LayoutImportResult> {
  if (file.size > maxImportFileBytes) {
    return {
      ok: false,
      error: `Choose a ClearFloor JSON file under ${Math.round(maxImportFileBytes / 1024)} KB.`,
    };
  }
  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, error: 'The selected file could not be read.' };
  }
  const layout = importLayoutFromJson(text);
  if (!layout) return { ok: false, error: 'Choose a valid ClearFloor layout using schema version 1.' };
  return { ok: true, layout };
}

function base64Url(binary: string): string {
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

export function encodeLayoutToHash(layout: Layout): string {
  const bytes = new TextEncoder().encode(JSON.stringify(layout));
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return hashPrefix + base64Url(binary);
}

export function decodeLayoutFromHash(hash: string): Layout | null {
  if (!hash.startsWith(hashPrefix) || hash.length > hashPrefix.length + maxHashPayloadLength) return null;
  const payload = hash.slice(hashPrefix.length);
  if (!/^[A-Za-z0-9_-]+$/.test(payload)) return null;

  try {
    const binary = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    if (base64Url(binary) !== payload) return null;
    const bytes = Uint8Array.from(binary, character => character.charCodeAt(0));
    return importLayoutFromJson(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
  } catch {
    return null;
  }
}

export function deleteBooth(layout: Layout, id: string): Layout {
  if (!layout.booths.some(booth => booth.id === id)) return layout;
  return {
    ...layout,
    booths: layout.booths.filter(booth => booth.id !== id),
    appliances: layout.appliances.filter(appliance => appliance.boothId !== id),
  };
}

export function deleteObstacle(layout: Layout, id: string): Layout {
  if (!layout.obstacles.some(obstacle => obstacle.id === id)) return layout;
  return {
    ...layout,
    obstacles: layout.obstacles.filter(obstacle => obstacle.id !== id),
  };
}

export function deleteOutlet(layout: Layout, id: string): Layout {
  if (!layout.outlets.some(outlet => outlet.id === id)) return layout;
  // Day 1 removes assignments with the outlet instead of keeping unassigned appliances.
  return {
    ...layout,
    outlets: layout.outlets.filter(outlet => outlet.id !== id),
    appliances: layout.appliances.filter(appliance => appliance.outletId !== id),
  };
}

export function reassignApplianceOutlet(layout: Layout, applianceId: string, outletId: string): Layout {
  if (!layout.outlets.some(outlet => outlet.id === outletId)) return layout;
  const current = layout.appliances.find(item => item.id === applianceId);
  if (!current || current.outletId === outletId) return layout;
  return {
    ...layout,
    appliances: layout.appliances.map(item => item.id === applianceId ? { ...item, outletId } : item),
  };
}

/** Whether two booths describe the same item in the same place. */
function sameBooth(a: Booth, b: Booth): boolean {
  return a.id === b.id && a.name === b.name && a.category === b.category && a.rotationDeg === b.rotationDeg
    && a.x === b.x && a.y === b.y && a.widthCells === b.widthCells && a.heightCells === b.heightCells;
}

/** Whether two obstacles describe the same item in the same place. */
function sameObstacle(a: Obstacle, b: Obstacle): boolean {
  return a.id === b.id && a.label === b.label
    && a.x === b.x && a.y === b.y && a.widthCells === b.widthCells && a.heightCells === b.heightCells;
}

/**
 * Replace a booth or an obstacle in the layout.
 *
 * An edit that changes no field gives the same layout back rather than a copy of it.
 * The history reducer treats a new object as a real edit, so a copy would put a step on
 * the undo stack that undoes nothing.
 */
export function updateSolid(layout: Layout, solid: Solid): Layout {
  if ('name' in solid) {
    const current = layout.booths.find(booth => booth.id === solid.id);
    if (!current || sameBooth(current, solid)) return layout;
    return { ...layout, booths: layout.booths.map(booth => booth.id === solid.id ? solid : booth) };
  }
  const current = layout.obstacles.find(obstacle => obstacle.id === solid.id);
  if (!current || sameObstacle(current, solid)) return layout;
  return { ...layout, obstacles: layout.obstacles.map(obstacle => obstacle.id === solid.id ? solid : obstacle) };
}

export interface DragPreview {
  valid: Solid;
  invalid: Solid | null;
}

/**
 * The layout the editor draws. A drag preview is a transient editor state, so the
 * printed packet keeps describing the committed layout instead of the preview.
 */
export function editorLayout(committed: Layout, preview: DragPreview | null): Layout {
  return preview ? updateSolid(committed, preview.valid) : committed;
}

export function clampPosition(rect: Rect, layout: Layout, x: number, y: number): Cell {
  return {
    x: Math.max(0, Math.min(Math.round(x), layout.room.widthCells - rect.widthCells)),
    y: Math.max(0, Math.min(Math.round(y), layout.room.heightCells - rect.heightCells)),
  };
}

export function moveSolid(layout: Layout, solidId: string, x: number, y: number): Layout | null {
  const solid = [...layout.booths, ...layout.obstacles].find(item => item.id === solidId);
  if (!solid) return null;
  const next = { ...solid, ...clampPosition(solid, layout, x, y) };
  if (!canPlace(layout, next, solid.id)) return null;
  return updateSolid(layout, next);
}

/**
 * Move a solid by a number of cells from where it is in this layout.
 *
 * The target is measured from the layout that is handed in, so a move applied to a plan
 * that changed in the meantime still steps from the item's current place and not from a
 * stale one.
 */
export function nudgeSolid(layout: Layout, solidId: string, dx: number, dy: number): Layout | null {
  const solid = [...layout.booths, ...layout.obstacles].find(item => item.id === solidId);
  if (!solid) return null;
  return moveSolid(layout, solidId, solid.x + dx, solid.y + dy);
}

type FixtureEditResult =
  | { ok: true; layout: Layout; fixture: Door | Outlet }
  | { ok: false; layout: Layout; error: string };

function outletInDoorway(outlet: Outlet, door: Door): boolean {
  // The outlet sits at the center of its wall cell, as in outletPoint.
  return outlet.wall === door.wall && outlet.offsetCells >= door.offsetCells
    && outlet.offsetCells < door.offsetCells + door.widthCells;
}

function placeDoor(layout: Layout, door: Door, next: Door): FixtureEditResult {
  if (next.widthCells < 1) {
    return { ok: false, layout, error: `${next.label} must be at least 0.5 m wide.` };
  }
  if (!isDoor(next, layout.room)) {
    return { ok: false, layout, error: `${door.label} needs 0.5 m between its opening and either corner.` };
  }
  // Older layouts can have an outlet inside an opening. Narrowing can only reduce that overlap.
  const hitsOutlet = next.widthCells >= door.widthCells
    && layout.outlets.some(outlet => outletInDoorway(outlet, next));
  if (!canPlaceDoor(layout, next, door.id) || hitsOutlet) {
    return { ok: false, layout, error: `${next.label} would overlap another door or outlet.` };
  }
  return {
    ok: true,
    fixture: next,
    layout: { ...layout, doors: layout.doors.map(item => item.id === next.id ? next : item) },
  };
}

/** Keep the starting edge fixed. The audit reports openings too narrow for a full footprint. */
export function resizeDoor(layout: Layout, id: string, step: -1 | 1): FixtureEditResult {
  const door = layout.doors.find(item => item.id === id);
  if (!door) return { ok: false, layout, error: 'Select a door to change its width.' };
  return placeDoor(layout, door, { ...door, widthCells: door.widthCells + step });
}

/** Step along the current wall, leaving clearance and cord conflicts for the live audit. */
export function nudgeFixture(layout: Layout, id: string, step: -1 | 1): FixtureEditResult {
  const door = layout.doors.find(item => item.id === id);
  if (door) return placeDoor(layout, door, { ...door, offsetCells: door.offsetCells + step });

  const outlet = layout.outlets.find(item => item.id === id);
  if (!outlet) return { ok: false, layout, error: 'Select a door or outlet to move it.' };
  const next = { ...outlet, offsetCells: outlet.offsetCells + step };
  if (!isOutlet(next, layout.room)) {
    return { ok: false, layout, error: `${outlet.label} would move past the end of its wall.` };
  }
  if (layout.outlets.some(item => item.id !== id && item.wall === next.wall && item.offsetCells === next.offsetCells)
    || layout.doors.some(item => outletInDoorway(next, item))) {
    return { ok: false, layout, error: `${outlet.label} would overlap another outlet or door.` };
  }
  return {
    ok: true,
    fixture: next,
    layout: { ...layout, outlets: layout.outlets.map(item => item.id === id ? next : item) },
  };
}

export function resizeSolid(layout: Layout, solidId: string, widthCells: number, heightCells: number): Layout | null {
  const solid = [...layout.booths, ...layout.obstacles].find(item => item.id === solidId);
  if (!solid) return null;
  const next = { ...solid, widthCells, heightCells };
  if (!canPlace(layout, next, solid.id)) return null;
  return updateSolid(layout, next);
}

export function rotateBoothInLayout(layout: Layout, boothId: string): Layout | null {
  const selected = layout.booths.find(booth => booth.id === boothId);
  if (!selected) return null;
  const rotated: Booth = {
    ...selected,
    widthCells: selected.heightCells,
    heightCells: selected.widthCells,
    rotationDeg: rotations[(rotations.indexOf(selected.rotationDeg) + 1) % rotations.length],
  };
  const next = { ...rotated, ...clampPosition(rotated, layout, rotated.x, rotated.y) };
  if (!canPlace(layout, next, selected.id)) return null;
  return updateSolid(layout, next);
}

function occupiedRoomSize(layout: Layout): { occupiedWidthCells: number; occupiedHeightCells: number } {
  let occupiedWidthCells = 0;
  let occupiedHeightCells = 0;
  for (const solid of [...layout.booths, ...layout.obstacles]) {
    occupiedWidthCells = Math.max(occupiedWidthCells, solid.x + solid.widthCells);
    occupiedHeightCells = Math.max(occupiedHeightCells, solid.y + solid.heightCells);
  }
  for (const door of layout.doors) {
    if (door.wall === 'N' || door.wall === 'S') {
      occupiedWidthCells = Math.max(occupiedWidthCells, door.offsetCells + door.widthCells + 1);
    } else {
      occupiedHeightCells = Math.max(occupiedHeightCells, door.offsetCells + door.widthCells + 1);
    }
  }
  for (const outlet of layout.outlets) {
    if (outlet.wall === 'N' || outlet.wall === 'S') {
      occupiedWidthCells = Math.max(occupiedWidthCells, outlet.offsetCells + 1);
    } else {
      occupiedHeightCells = Math.max(occupiedHeightCells, outlet.offsetCells + 1);
    }
  }
  return { occupiedWidthCells, occupiedHeightCells };
}

export function minRoomSize(layout: Layout): { minWidthCells: number; minHeightCells: number } {
  const { occupiedWidthCells, occupiedHeightCells } = occupiedRoomSize(layout);
  return {
    minWidthCells: Math.max(minRoomWidthCells, occupiedWidthCells),
    minHeightCells: Math.max(minRoomHeightCells, occupiedHeightCells),
  };
}

export type RoomResizeResult =
  | { ok: true; layout: Layout }
  | { ok: false; minWidthCells: number; minHeightCells: number; error: string };

export function resizeRoom(layout: Layout, widthCells: number, heightCells: number): RoomResizeResult {
  const { occupiedWidthCells, occupiedHeightCells } = occupiedRoomSize(layout);
  const minWidthCells = Math.max(minRoomWidthCells, occupiedWidthCells);
  const minHeightCells = Math.max(minRoomHeightCells, occupiedHeightCells);
  const step = layout.room.cellSizeMeters;
  if (!Number.isInteger(widthCells) || !Number.isInteger(heightCells)
    || widthCells < 1 || heightCells < 1
    || widthCells > maxRoomWidthCells || heightCells > maxRoomHeightCells) {
    return {
      ok: false, minWidthCells, minHeightCells,
      error: `Room size must stay between ${(minRoomWidthCells * step).toFixed(1)} × ${(minRoomHeightCells * step).toFixed(1)} m and ${(maxRoomWidthCells * step).toFixed(1)} × ${(maxRoomHeightCells * step).toFixed(1)} m.`,
    };
  }
  if (widthCells < minWidthCells || heightCells < minHeightCells) {
    if (widthCells < occupiedWidthCells || heightCells < occupiedHeightCells) {
      return {
        ok: false, minWidthCells, minHeightCells,
        error: `Cannot shrink below ${(minWidthCells * step).toFixed(1)} m × ${(minHeightCells * step).toFixed(1)} m while items occupy that area.`,
      };
    }
    return {
      ok: false, minWidthCells, minHeightCells,
      error: `Room size must stay between ${(minRoomWidthCells * step).toFixed(1)} × ${(minRoomHeightCells * step).toFixed(1)} m and ${(maxRoomWidthCells * step).toFixed(1)} × ${(maxRoomHeightCells * step).toFixed(1)} m.`,
    };
  }
  if (widthCells === layout.room.widthCells && heightCells === layout.room.heightCells) {
    return { ok: true, layout };
  }
  return { ok: true, layout: { ...layout, room: { ...layout.room, widthCells, heightCells } } };
}

export interface History {
  past: Layout[];
  present: Layout;
  future: Layout[];
}

export type HistoryAction =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'edit'; update: (layout: Layout) => Layout };

export function createHistory(present: Layout): History {
  return { past: [], present, future: [] };
}

export function historyReducer(history: History, action: HistoryAction): History {
  const { past, present, future } = history;
  switch (action.type) {
    case 'undo':
      if (!past.length) return history;
      return { past: past.slice(0, -1), present: past[past.length - 1], future: [present, ...future] };
    case 'redo':
      if (!future.length) return history;
      return { past: [...past, present], present: future[0], future: future.slice(1) };
    case 'edit': {
      // An update that returns nothing leaves the plan alone: a refused move must not be
      // able to leave the editor without a layout to draw.
      const next = action.update(present) as Layout | null | undefined;
      if (!next || next === present) return history;
      return { past: [...past, present].slice(-historyLimit), present: next, future: [] };
    }
  }
}
