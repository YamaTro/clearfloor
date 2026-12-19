import { categories, rotations, voltages, walls } from './types';
import type { Appliance, Booth, Door, Layout, Obstacle, Outlet, Rect, Room, Wall } from './types';

export { canPlace, rectsOverlap } from './audit';

export const maxHashPayloadLength = 32 * 1024;
const maxRoomCells = 65_536;
const hashPrefix = '#l=';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isInteger(value: unknown, minimum: number): value is number {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= minimum;
}

function isNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value);
}

function isAmps(value: unknown): value is number {
  return isNumber(value) && value > 0 && value * 100 > 0 && Number.isFinite(value * 230);
}

function isRoom(value: unknown): value is Room {
  return isRecord(value) && isInteger(value.widthCells, 1) && isInteger(value.heightCells, 1)
    && value.widthCells * value.heightCells <= maxRoomCells && value.cellSizeMeters === 0.5
    && voltages.some(voltage => voltage === value.voltage) && isAmps(value.defaultBreakerAmps);
}

function isRect(value: Record<string, unknown>, room: Room): value is Record<string, unknown> & Rect {
  return isInteger(value.x, 0) && isInteger(value.y, 0)
    && isInteger(value.widthCells, 1) && isInteger(value.heightCells, 1)
    && value.x + value.widthCells <= room.widthCells && value.y + value.heightCells <= room.heightCells;
}

function isId(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

function isBooth(value: unknown, room: Room): value is Booth {
  return isRecord(value) && isId(value.id) && isRect(value, room) && typeof value.name === 'string'
    && categories.some(category => category === value.category)
    && rotations.some(rotation => rotation === value.rotationDeg);
}

function isObstacle(value: unknown, room: Room): value is Obstacle {
  return isRecord(value) && isId(value.id) && isRect(value, room) && typeof value.label === 'string';
}

function wallLength(room: Room, wall: Wall): number {
  return wall === 'N' || wall === 'S' ? room.widthCells : room.heightCells;
}

function isDoor(value: unknown, room: Room): value is Door {
  if (!isRecord(value)) return false;
  const wall = walls.find(wall => wall === value.wall);
  return wall !== undefined && isId(value.id) && typeof value.label === 'string'
    && (value.kind === 'entrance' || value.kind === 'fire_exit') && isInteger(value.offsetCells, 0)
    && isInteger(value.widthCells, 1) && value.offsetCells + value.widthCells <= wallLength(room, wall);
}

function isOutlet(value: unknown, room: Room): value is Outlet {
  if (!isRecord(value)) return false;
  const wall = walls.find(wall => wall === value.wall);
  return wall !== undefined && isId(value.id) && typeof value.label === 'string'
    && isInteger(value.offsetCells, 0) && value.offsetCells < wallLength(room, wall)
    && (value.breakerAmps === null || isAmps(value.breakerAmps));
}

function isAppliance(value: unknown, boothIds: Set<string>, outletIds: Set<string>): value is Appliance {
  return isRecord(value) && isId(value.id) && isId(value.boothId) && isId(value.outletId)
    && boothIds.has(value.boothId) && outletIds.has(value.outletId)
    && typeof value.applianceName === 'string' && isNumber(value.watts) && value.watts >= 0;
}

export function validateLayout(value: unknown): Layout | null {
  if (!isRecord(value)) return null;
  const { schemaVersion, title, presetId, room, booths, obstacles, doors, outlets, appliances } = value;
  if (schemaVersion !== 1 || typeof title !== 'string' || typeof presetId !== 'string' || !isRoom(room)) return null;
  if (!Array.isArray(booths) || !booths.every(item => isBooth(item, room))
    || !Array.isArray(obstacles) || !obstacles.every(item => isObstacle(item, room))
    || !Array.isArray(doors) || !doors.every(item => isDoor(item, room))
    || !Array.isArray(outlets) || !outlets.every(item => isOutlet(item, room))) return null;

  const boothIds = new Set(booths.map(booth => booth.id));
  const outletIds = new Set(outlets.map(outlet => outlet.id));
  if (!Array.isArray(appliances) || !appliances.every(item => isAppliance(item, boothIds, outletIds))) return null;
  const ids = [...booths, ...obstacles, ...doors, ...outlets, ...appliances].map(item => item.id);
  if (new Set(ids).size !== ids.length) return null;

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
  return {
    ...layout,
    booths: layout.booths.filter(booth => booth.id !== id),
    appliances: layout.appliances.filter(appliance => appliance.boothId !== id),
  };
}

export function deleteOutlet(layout: Layout, id: string): Layout {
  // Day 1 removes assignments with the outlet instead of keeping unassigned appliances.
  return {
    ...layout,
    outlets: layout.outlets.filter(outlet => outlet.id !== id),
    appliances: layout.appliances.filter(appliance => appliance.outletId !== id),
  };
}
