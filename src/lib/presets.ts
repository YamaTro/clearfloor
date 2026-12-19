import type { Appliance, Booth, Door, Layout, Obstacle, Outlet } from './types';

function venue(presetId: string, title: string, widthCells: number, heightCells: number): Layout {
  return {
    schemaVersion: 1, title, presetId,
    room: { widthCells, heightCells, cellSizeMeters: 0.5, voltage: 100, defaultBreakerAmps: 15 },
    booths: [], obstacles: [], doors: [], outlets: [], appliances: [],
  };
}

function booth(id: string, name: string, category: Booth['category'], x: number, y: number,
  widthCells: number, heightCells: number, rotationDeg: Booth['rotationDeg']): Booth {
  return { id, name, category, x, y, widthCells, heightCells, rotationDeg };
}

function obstacle(id: string, label: string, x: number, y: number, widthCells: number, heightCells: number): Obstacle {
  return { id, label, x, y, widthCells, heightCells };
}

function door(id: string, label: string, kind: Door['kind'], wall: Door['wall'], offsetCells: number): Door {
  return { id, label, kind, wall, offsetCells, widthCells: 3 };
}

function outlet(id: string, label: string, wall: Outlet['wall'], offsetCells: number): Outlet {
  return { id, label, wall, offsetCells, breakerAmps: null };
}

function appliance(id: string, boothId: string, applianceName: string, watts: number, outletId: string): Appliance {
  return { id, boothId, outletId, applianceName, watts };
}

export function presetA(): Layout {
  return {
    ...venue('A', 'Gym Fair (3 Issues Demo)', 40, 28),
    doors: [
      door('main-entrance', 'Main Entrance', 'entrance', 'S', 18),
      door('north-exit', 'North Fire Exit', 'fire_exit', 'N', 16),
      door('west-exit', 'West Fire Exit', 'fire_exit', 'W', 16),
    ],
    obstacles: [
      obstacle('bleachers', 'Bleacher Stack', 0, 10, 6, 2),
      obstacle('alcove', 'Alcove Wall', 8, 0, 2, 6),
      obstacle('pillar', 'Center Pillar', 20, 14, 2, 2),
    ],
    outlets: [
      outlet('outlet-a', 'Outlet A', 'N', 2),
      outlet('outlet-b', 'Outlet B', 'E', 16),
      outlet('outlet-c', 'Outlet C', 'E', 12),
      outlet('outlet-d', 'Outlet D', 'S', 28),
    ],
    booths: [
      booth('robotics', 'Robotics Club', 'Tech/Demo', 0, 0, 4, 4, 0),
      booth('book-swap', 'Book & Zine Swap', 'Info', 7, 6, 4, 6, 0),
      booth('chemistry', 'Chemistry Live Demo', 'Tech/Demo', 24, 0, 6, 4, 0),
      booth('hot-tea', 'Hot Tea & Cocoa', 'Food', 34, 11, 6, 4, 270),
      booth('takoyaki', 'Takoyaki Griddle', 'Food', 34, 15, 6, 4, 270),
      booth('welcome', 'Welcome & Map Desk', 'Info', 11, 18, 4, 4, 0),
      booth('quiet-reading', 'Quiet Reading Corner', 'Quiet/Sensory', 0, 24, 6, 4, 180),
      booth('student-band', 'Student Band Stage', 'Stage/Loud', 26, 24, 6, 4, 180),
    ],
    appliances: [
      appliance('projector', 'robotics', 'Projector', 300, 'outlet-a'),
      appliance('robotics-laptop', 'robotics', 'Laptop', 65, 'outlet-a'),
      appliance('gym-kettle', 'hot-tea', 'Kettle', 1200, 'outlet-b'),
      appliance('griddle', 'takoyaki', 'Griddle', 1000, 'outlet-b'),
      appliance('gym-pa', 'student-band', 'PA Amp', 450, 'outlet-d'),
    ],
  };
}

export function presetB(): Layout {
  return {
    ...venue('B', 'Community Market Hall', 32, 24),
    doors: [
      door('main-entrance', 'Main Entrance', 'entrance', 'S', 14),
      door('north-exit', 'North Fire Exit', 'fire_exit', 'N', 14),
    ],
    obstacles: [
      obstacle('west-pillar', 'West Pillar', 8, 10, 2, 2),
      obstacle('east-pillar', 'East Pillar', 22, 10, 2, 2),
    ],
    outlets: [
      outlet('outlet-w1', 'Outlet W1', 'W', 3),
      outlet('outlet-e1', 'Outlet E1', 'E', 11),
      outlet('outlet-n1', 'Outlet N1', 'N', 29),
    ],
    booths: [
      booth('produce', 'Local Produce', 'Food', 0, 0, 4, 6, 90),
      booth('crafts', 'Handmade Crafts', 'Info', 0, 18, 4, 6, 90),
      booth('sensory-lounge', 'Sensory-Friendly Lounge', 'Quiet/Sensory', 20, 0, 4, 4, 90),
      booth('folk-stage', 'Acoustic Folk Stage', 'Stage/Loud', 28, 0, 4, 6, 270),
      booth('coffee', 'Coffee Cart', 'Food', 28, 9, 4, 6, 270),
      booth('market-swap', 'Swap Table', 'Info', 28, 18, 4, 6, 270),
    ],
    appliances: [
      appliance('market-laptop', 'produce', 'Laptop', 65, 'outlet-w1'),
      appliance('market-pa', 'folk-stage', 'PA Amp', 400, 'outlet-n1'),
      appliance('market-kettle', 'coffee', 'Kettle', 1200, 'outlet-e1'),
    ],
  };
}

export function presetC(): Layout {
  return {
    ...venue('C', 'Blank Venue', 30, 20),
    doors: [
      door('main-entrance', 'Main Entrance', 'entrance', 'S', 13),
      door('north-exit', 'North Fire Exit', 'fire_exit', 'N', 13),
    ],
    outlets: [
      outlet('outlet-west', 'Outlet West', 'W', 10),
      outlet('outlet-east', 'Outlet East', 'E', 10),
    ],
  };
}

export const presets = [
  { id: 'A', title: 'Gym Fair (3 Issues Demo)', create: presetA },
  { id: 'B', title: 'Community Market Hall', create: presetB },
  { id: 'C', title: 'Blank Venue', create: presetC },
];
