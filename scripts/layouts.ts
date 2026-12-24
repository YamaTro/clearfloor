import type { Appliance, Booth, Door, Layout, Obstacle, Outlet, Room } from '../src/lib/types';

export function room(widthCells: number, heightCells: number): Room {
  return { widthCells, heightCells, cellSizeMeters: 0.5, voltage: 100, defaultBreakerAmps: 15 };
}

/**
 * A dense hall in the largest room the editor allows, packed with booths,
 * fixed obstacles, wall outlets and appliances that each need a cord check.
 */
export function denseLayout(boothColumns: number, boothRows: number, applianceCount: number): Layout {
  const booths: Booth[] = [];
  for (let row = 0; row < boothRows; row++) {
    for (let column = 0; column < boothColumns; column++) {
      booths.push({
        id: 'booth-' + row + '-' + column,
        name: 'Booth ' + row + '-' + column,
        category: 'Info',
        x: column * 6,
        y: row * 5,
        widthCells: 4,
        heightCells: 4,
        rotationDeg: 0,
      });
    }
  }
  const obstacles: Obstacle[] = [];
  for (let index = 0; index < 12; index++) {
    obstacles.push({ id: 'pillar-' + index, label: 'Pillar ' + index, x: 58, y: index * 3, widthCells: 2, heightCells: 2 });
  }
  const doors: Door[] = [
    { id: 'entrance', label: 'Main Entrance', kind: 'entrance', wall: 'S', offsetCells: 27, widthCells: 3 },
    { id: 'exit-n', label: 'North Fire Exit', kind: 'fire_exit', wall: 'N', offsetCells: 27, widthCells: 3 },
  ];
  const outlets: Outlet[] = [];
  for (let index = 0; index < 12; index++) {
    outlets.push({ id: 'outlet-' + index, label: 'Outlet ' + index, wall: 'N', offsetCells: index * 4, breakerAmps: null });
  }
  const appliances: Appliance[] = [];
  for (let index = 0; index < applianceCount; index++) {
    const booth = booths[index % booths.length];
    appliances.push({
      id: 'appliance-' + index,
      boothId: booth.id,
      outletId: outlets[index % outlets.length].id,
      applianceName: 'Load ' + index,
      watts: 150,
    });
  }
  return {
    schemaVersion: 1,
    title: 'Dense Hall', presetId: 'bench',
    room: room(60, 40),
    booths, obstacles, doors, outlets, appliances,
  };
}

/** Keep a three-cell aisle from the entrance to the exit through an otherwise dense hall. */
export function denseLayoutWithAisle(): Layout {
  const layout = denseLayout(10, 8, 40);
  return {
    ...layout,
    title: 'Dense Hall with Aisle',
    booths: layout.booths.map(booth => booth.x >= 30 ? { ...booth, x: booth.x + 1 } : booth),
    obstacles: layout.obstacles.map(obstacle => ({ ...obstacle, x: 59, widthCells: 1 })),
    doors: layout.doors.map(door => ({ ...door, offsetCells: 28 })),
  };
}
