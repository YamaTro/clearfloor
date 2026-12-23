export const categories = ['Food', 'Tech/Demo', 'Stage/Loud', 'Quiet/Sensory', 'Info'] as const;
export const rotations = [0, 90, 180, 270] as const;
export const walls = ['N', 'S', 'E', 'W'] as const;
export const voltages = [100, 120, 230] as const;

export type Category = (typeof categories)[number];
export type Rotation = (typeof rotations)[number];
export type Wall = (typeof walls)[number];
export type Voltage = (typeof voltages)[number];

export interface Cell {
  x: number;
  y: number;
}

export interface Rect extends Cell {
  widthCells: number;
  heightCells: number;
}

export interface Booth extends Rect {
  id: string;
  name: string;
  category: Category;
  rotationDeg: Rotation;
}

export interface Obstacle extends Rect {
  id: string;
  label: string;
}

export interface Door {
  id: string;
  label: string;
  kind: 'entrance' | 'fire_exit';
  wall: Wall;
  offsetCells: number;
  widthCells: number;
}

export interface Outlet {
  id: string;
  label: string;
  wall: Wall;
  offsetCells: number;
  breakerAmps: number | null;
}

export interface Appliance {
  id: string;
  boothId: string;
  outletId: string;
  applianceName: string;
  watts: number;
}

export interface Room {
  widthCells: number;
  heightCells: number;
  cellSizeMeters: 0.5;
  voltage: Voltage;
  defaultBreakerAmps: number;
}

export interface Layout {
  schemaVersion: 1;
  title: string;
  presetId: string;
  room: Room;
  booths: Booth[];
  obstacles: Obstacle[];
  doors: Door[];
  outlets: Outlet[];
  appliances: Appliance[];
}

export const ruleCodes = [
  'UNREACHABLE_BOOTH', 'PINCH_POINT', 'EXIT_BLOCKED',
  'BREAKER_OVERLOAD', 'CORD_CROSSING', 'ACOUSTIC_CONFLICT',
] as const;

export interface AuditIssue {
  id: string;
  ruleCode: (typeof ruleCodes)[number];
  severity: 'error' | 'warning';
  title: string;
  message: string;
  targetIds: string[];
  cells: Cell[];
}

export type LoadBand = 'green' | 'amber' | 'red';

export interface OutletLoad {
  outletId: string;
  loadWatts: number;
  limitWatts: number;
  percent: number;
  band: LoadBand;
}

export interface AuditResult {
  issues: AuditIssue[];
  /** Row-major reach grid: one byte per room cell, 1 where the modeled wheelchair route reaches it. */
  reachableCells: Uint8Array;
  outletLoads: OutletLoad[];
}
