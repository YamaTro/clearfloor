import { describe, expect, it } from 'vitest';
import { auditLayout } from './audit';
import { presetA, presetB, presetC } from './presets';
import { canPlaceDoor, clampDoorOffset, createHistory, decodeLayoutFromHash, deleteBooth, deleteObstacle,
  deleteOutlet, editorLayout, encodeLayoutToHash, exportLayoutToJson, historyLimit, historyReducer,
  importLayoutFile, importLayoutFromJson,
  isValidBreakerAmps, maxApplianceWatts, maxBreakerAmps, maxHashPayloadLength, maxImportFileBytes, maxImportedAppliances,
  maxImportedBooths, maxImportedDoors, maxImportedIdLength, maxImportedLabelLength, maxImportedObstacles, maxImportedOutlets,
  maxImportedPresetIdLength, maxImportedTitleLength,
  maxRoomHeightCells, maxRoomWidthCells,
  minBreakerAmps, minRoomHeightCells, minRoomSize, minRoomWidthCells, moveSolid, reassignApplianceOutlet, resizeRoom,
  resizeSolid, rotateBoothInLayout, validateLayout } from './state';
import type { Layout } from './types';

/**
 * Grow a layout with padded booths until its JSON is exactly the requested number of bytes.
 * The share-link limit is measured in bytes, and the venue title is now bounded, so the
 * payload is padded with item names instead of with an unbounded title.
 */
function layoutWithByteLength(layout: Layout, targetBytes: number): Layout {
  const byteLength = (value: Layout) => new TextEncoder().encode(JSON.stringify(value)).length;
  for (let count = 0; count < 500; count++) {
    const padded: Layout = { ...layout, booths: [...layout.booths] };
    for (let index = 0; index < count; index++) {
      padded.booths.push({
        id: 'pad-' + index, name: '', category: 'Info',
        x: index % 30, y: Math.floor(index / 30), widthCells: 1, heightCells: 1, rotationDeg: 0,
      });
    }
    // The last booth's name is the tuning knob: every ASCII character is one byte.
    const nameLength = targetBytes - byteLength(padded);
    if (nameLength >= 1 && nameLength <= maxImportedLabelLength) {
      padded.booths[padded.booths.length - 1].name = 'a'.repeat(nameLength);
      return padded;
    }
  }
  throw new Error('could not build a layout of ' + targetBytes + ' bytes');
}

describe('layout state', () => {
  it('TC-10 round-trips a complete layout with UTF-8 text', () => {
    const layout = presetA();
    layout.title = 'Marché & Makers 🛠️';
    const hash = encodeLayoutToHash(layout);
    expect(hash).toMatch(/^#l=[A-Za-z0-9_-]+$/);
    const decoded = decodeLayoutFromHash(hash);
    expect(decoded).toEqual(layout);
    expect(auditLayout(decoded!).issues).toEqual(auditLayout(layout).issues);
    expect(importLayoutFromJson(exportLayoutToJson(layout))).toEqual(layout);
  });

  it('accepts a valid share URL at the fragment limit and rejects the next byte', () => {
    const layout = layoutWithByteLength(
      { ...presetC(), title: '祭り #2 & Makers 🛠️' },
      // Three UTF-8 bytes fit into four base64url characters at this boundary.
      (maxHashPayloadLength * 3) / 4,
    );
    const url = new URL('https://example.test/clearfloor/?view=plan#previous');
    url.hash = encodeLayoutToHash(layout);

    expect(url.hash.length).toBe('#l='.length + maxHashPayloadLength);
    expect(decodeLayoutFromHash(new URL(url.href).hash)).toEqual(layout);

    url.hash = encodeLayoutToHash({ ...layout, title: `${layout.title}!` });
    expect(url.hash.length).toBe('#l='.length + maxHashPayloadLength + 2);
    expect(decodeLayoutFromHash(url.hash)).toBeNull();
  });

  it('rejects a share payload that is not in canonical base64url form', () => {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    const payloadBytes = (payload: string) => {
      const remainder = payload.length % 4;
      return 3 * Math.floor(payload.length / 4) + (remainder === 2 ? 1 : remainder === 3 ? 2 : 0);
    };

    // Pick a title whose payload keeps spare bits in the final base64url character.
    let layout = presetA();
    let payload = encodeLayoutToHash(layout).slice('#l='.length);
    let padding = 0;
    while (payloadBytes(payload) % 3 === 0) {
      layout = { ...layout, title: `${layout.title}${'x'.repeat(++padding)}` };
      payload = encodeLayoutToHash(layout).slice('#l='.length);
    }

    // Setting the spare bits changes the text but decodes to the same bytes, so only the
    // canonical form of a share payload is accepted.
    const lastValue = alphabet.indexOf(payload[payload.length - 1]);
    const nonCanonical = payload.slice(0, -1) + alphabet[lastValue | 1];
    expect(nonCanonical).not.toBe(payload);
    expect(decodeLayoutFromHash('#l=' + nonCanonical)).toBeNull();
    expect(decodeLayoutFromHash('#l=' + payload)).toEqual(layout);
  });

  it('rejects a share payload that decodes to a layout failing validation', () => {
    const overlapping = presetC();
    overlapping.booths = [
      { id: 'a', name: 'A', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
      { id: 'b', name: 'B', category: 'Info', x: 6, y: 6, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const json = JSON.stringify(overlapping);
    const payload = btoa(json).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');

    expect(decodeLayoutFromHash('#l=' + payload)).toBeNull();
  });
  it('TC-11 exports and re-imports valid JSON and rejects broken JSON safely', () => {
    const edited = presetA();
    edited.title = 'Custom School Fair';
    const exported = exportLayoutToJson(edited);
    const blank = presetC();
    expect(blank.booths).toHaveLength(0);
    expect(importLayoutFromJson(exported)).toEqual(edited);

    expect(importLayoutFromJson('')).toBeNull();
    expect(importLayoutFromJson('{broken json')).toBeNull();
    expect(importLayoutFromJson('null')).toBeNull();
    expect(importLayoutFromJson('[]')).toBeNull();
    expect(importLayoutFromJson(JSON.stringify({ schemaVersion: 1, title: 'Missing room' }))).toBeNull();
  });

  it.each([
    ['corrupted base64url', '#l=!!!bad'],
    ['invalid character', '#l=abc!'],
    ['truncated payload', encodeLayoutToHash(presetC()).slice(0, 24)],
    ['invalid JSON', '#l=Zg'],
    ['invalid UTF-8', '#l=_w'],
    ['empty payload', '#l='],
    ['oversized payload (>32KB)', '#l=' + 'A'.repeat(32 * 1024 + 1)],
    ['unrelated fragment', '#other'],
  ])(
    'TC-19 rejects %s',
    (_, hash) => expect(decodeLayoutFromHash(hash)).toBeNull(),
  );

  it.each([0, 2, 99, undefined, '1'])(
    'TC-20 rejects schemaVersion=%s in JSON and in the hash',
    schemaVersion => {
      const bad = { ...presetC(), schemaVersion };
      if (schemaVersion === undefined) delete (bad as Record<string, unknown>).schemaVersion;
      const json = JSON.stringify(bad);
      const payload = btoa(json).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
      expect(validateLayout(bad)).toBeNull();
      expect(importLayoutFromJson(json)).toBeNull();
      expect(decodeLayoutFromHash(`#l=${payload}`)).toBeNull();
    },
  );

  it('rejects malformed geometry, ambiguous ids and dangling appliance references', () => {
    const layout = presetA();
    expect(validateLayout({ ...layout, room: { ...layout.room, widthCells: 5 } })).toBeNull();
    expect(validateLayout({ ...layout, outlets: [...layout.outlets, layout.outlets[0]] })).toBeNull();
    expect(validateLayout({ ...layout, appliances: [{ ...layout.appliances[0], outletId: 'missing' }] })).toBeNull();
    expect(importLayoutFromJson('{"schemaVersion":1,')).toBeNull();
  });

  it('TC-27 rejects a room size outside the range the editor can resize', () => {
    const huge = presetC();
    huge.room = { ...huge.room, widthCells: 100, heightCells: 100 };
    huge.booths = [{ id: 'far', name: 'Far Booth', category: 'Info', x: 90, y: 90, widthCells: 4, heightCells: 4, rotationDeg: 0 }];
    // The room control stops at 60 x 40 cells, so a larger room can never be resized back
    // into the supported range once items sit in the far corner of the plan.
    expect(validateLayout(huge)).toBeNull();
    expect(importLayoutFromJson(exportLayoutToJson(huge))).toBeNull();
    expect(decodeLayoutFromHash(encodeLayoutToHash(huge))).toBeNull();

    const tiny = presetC();
    tiny.room = { ...tiny.room, widthCells: 8, heightCells: 8 };
    tiny.booths = [];
    tiny.obstacles = [];
    tiny.doors = [];
    tiny.outlets = [];
    expect(validateLayout(tiny)).toBeNull();
  });

  it('TC-27 accepts rooms at both ends of the supported range', () => {
    const large = presetC();
    large.room = { ...large.room, widthCells: maxRoomWidthCells, heightCells: maxRoomHeightCells };
    expect(validateLayout(large)).toEqual(large);
    expect(importLayoutFromJson(exportLayoutToJson(large))).toEqual(large);
    expect(decodeLayoutFromHash(encodeLayoutToHash(large))).toEqual(large);

    const small = presetC();
    small.room = { ...small.room, widthCells: minRoomWidthCells, heightCells: minRoomHeightCells };
    small.booths = [];
    small.obstacles = [];
    small.doors = [];
    small.outlets = [];
    expect(validateLayout(small)).toEqual(small);
  });

  it('TC-18 removes appliances and drops circuit load when a booth is deleted', () => {
    const layout = presetA();
    const updated = deleteBooth(layout, 'hot-tea');
    expect(updated.booths.some(booth => booth.id === 'hot-tea')).toBe(false);
    expect(updated.appliances.some(appliance => appliance.boothId === 'hot-tea')).toBe(false);
    expect(layout.appliances).toHaveLength(5);
    expect(validateLayout(updated)).toEqual(updated);
    expect(auditLayout(updated).outletLoads.find(load => load.outletId === 'outlet-b')?.loadWatts).toBe(1000);
    expect(auditLayout(updated).issues.some(issue => issue.ruleCode === 'BREAKER_OVERLOAD')).toBe(false);
  });

  it('TC-18 removes appliance assignments with zero dangling IDs when an outlet is deleted', () => {
    const layout = presetA();
    const updated = deleteOutlet(layout, 'outlet-b');
    expect(updated.outlets.some(outlet => outlet.id === 'outlet-b')).toBe(false);
    expect(updated.appliances.map(appliance => appliance.id)).toEqual(['projector', 'robotics-laptop', 'gym-pa']);
    expect(updated.booths).toEqual(layout.booths);
    expect(validateLayout(updated)).toEqual(updated);
    expect(auditLayout(updated).issues.some(issue => issue.ruleCode === 'BREAKER_OVERLOAD')).toBe(false);
  });
});

describe('editing constraints and history', () => {
  it('TC-13 restores exact geometry, power and audit across 3 edits, 3 undos and 2 redos', () => {
    const s0 = presetA();
    let history = createHistory(s0);

    // Edit 1: move Book & Zine Swap to (9, 6)
    history = historyReducer(history, {
      type: 'edit',
      update: current => moveSolid(current, 'book-swap', 9, 6) ?? current,
    });
    const s1 = history.present;
    expect(auditLayout(s1).issues.map(issue => issue.ruleCode)).toEqual(['BREAKER_OVERLOAD']);

    // Edit 2: reassign Kettle from Outlet B to Outlet C
    history = historyReducer(history, {
      type: 'edit',
      update: current => ({
        ...current,
        appliances: current.appliances.map(item => item.id === 'gym-kettle' ? { ...item, outletId: 'outlet-c' } : item),
      }),
    });
    const s2 = history.present;
    expect(auditLayout(s2).issues).toHaveLength(0);

    // Edit 3: switch room voltage to 120 V
    history = historyReducer(history, {
      type: 'edit',
      update: current => ({ ...current, room: { ...current.room, voltage: 120 } }),
    });
    const s3 = history.present;
    expect(s3.room.voltage).toBe(120);

    // Undo 3x
    history = historyReducer(history, { type: 'undo' });
    expect(history.present).toEqual(s2);
    expect(auditLayout(history.present).issues).toHaveLength(0);

    history = historyReducer(history, { type: 'undo' });
    expect(history.present).toEqual(s1);
    expect(auditLayout(history.present).issues.map(issue => issue.ruleCode)).toEqual(['BREAKER_OVERLOAD']);

    history = historyReducer(history, { type: 'undo' });
    expect(history.present).toEqual(s0);
    expect(auditLayout(history.present).issues).toHaveLength(3);

    // Redo 2x
    history = historyReducer(history, { type: 'redo' });
    expect(history.present).toEqual(s1);
    history = historyReducer(history, { type: 'redo' });
    expect(history.present).toEqual(s2);
    expect(auditLayout(history.present).issues).toHaveLength(0);
    expect(history.future).toEqual([s3]);
  });

  it('TC-13 enforces the 50-snapshot undo cap and clears redo on new edit', () => {
    let history = createHistory(presetC());
    for (let step = 1; step <= historyLimit + 5; step++) {
      history = historyReducer(history, {
        type: 'edit',
        update: current => ({ ...current, title: `Edit ${step}` }),
      });
    }
    expect(history.past).toHaveLength(historyLimit);
    history = historyReducer(history, { type: 'undo' });
    expect(history.future).toHaveLength(1);
    history = historyReducer(history, {
      type: 'edit',
      update: current => ({ ...current, title: 'Branch Edit' }),
    });
    expect(history.future).toHaveLength(0);
    expect(history.present.title).toBe('Branch Edit');
  });

  it('keeps both history branches when a blocked move or unchanged assignment follows undo', () => {
    const gym = presetA();
    const moved = moveSolid(gym, 'book-swap', 9, 6)!;
    const reassigned = reassignApplianceOutlet(moved, 'gym-kettle', 'outlet-c');
    let history = createHistory(gym);
    history = historyReducer(history, { type: 'edit', update: () => moved });
    history = historyReducer(history, { type: 'edit', update: () => reassigned });
    const undone = historyReducer(history, { type: 'undo' });

    const blocked = historyReducer(undone, {
      type: 'edit', update: current => moveSolid(current, 'book-swap', 7, 4) ?? current,
    });
    const unchanged = historyReducer(blocked, {
      type: 'edit', update: current => reassignApplianceOutlet(current, 'gym-kettle', 'outlet-b'),
    });
    expect(blocked).toBe(undone);
    expect(unchanged).toBe(undone);
    expect(historyReducer(unchanged, { type: 'undo' }).present).toEqual(gym);
    expect(historyReducer(unchanged, { type: 'redo' }).present).toEqual(reassigned);
  });

  it('TC-14 rotates a 6x4 booth near the East wall and clamps inside room bounds', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'east-booth', name: 'East Booth', category: 'Food', x: 24, y: 16, widthCells: 6, heightCells: 4, rotationDeg: 270 },
    ];
    // Rotating 6x4 -> 4x6 at (24,16) in 30x20 would reach y=22; must clamp y to 14.
    const rotated = rotateBoothInLayout(layout, 'east-booth');
    expect(rotated).not.toBeNull();
    expect(rotated!.booths[0]).toMatchObject({ x: 24, y: 14, widthCells: 4, heightCells: 6, rotationDeg: 0 });

    // Rotating 4x6 back -> 6x4 when flush at x=26 in 30x20 clamps x from 26 to 24.
    const flushEast = moveSolid(rotated!, 'east-booth', 26, 14)!;
    const rotatedBack = rotateBoothInLayout(flushEast, 'east-booth');
    expect(rotatedBack).not.toBeNull();
    expect(rotatedBack!.booths[0]).toMatchObject({ x: 24, y: 14, widthCells: 6, heightCells: 4, rotationDeg: 90 });

    // Rejects rotation when clamped footprint would overlap another solid.
    const blocked = {
      ...flushEast,
      obstacles: [{ id: 'pillar', label: 'Pillar', x: 24, y: 14, widthCells: 2, heightCells: 2 }],
    };
    expect(rotateBoothInLayout(blocked, 'east-booth')).toBeNull();
  });

  it('TC-15 rejects overlapping moves, resizes and imported layouts with overlapping solids', () => {
    const layout = presetA();
    // Moving Book & Zine Swap into Alcove Wall or Bleacher Stack is rejected.
    expect(moveSolid(layout, 'book-swap', 7, 4)).toBeNull();
    expect(moveSolid(layout, 'book-swap', 4, 9)).toBeNull();
    // Resizing Welcome Desk (11,18,4x4) into Center Pillar (20,14,2x2) or another booth is rejected.
    expect(resizeSolid(layout, 'robotics', 9, 4)).toBeNull();
    expect(resizeSolid(layout, 'welcome', 4, 6)).not.toBeNull();

    // validateLayout rejects overlapping solids in imported JSON.
    const overlapping = presetC();
    overlapping.booths = [
      { id: 'a', name: 'A', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
      { id: 'b', name: 'B', category: 'Info', x: 6, y: 6, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    expect(validateLayout(overlapping)).toBeNull();
  });

  it('TC-16 blocks shrinking a room below occupied items and allows valid room resizing', () => {
    const layout = presetA();
    expect(minRoomSize(layout)).toEqual({ minWidthCells: 40, minHeightCells: 28 });
    const blocked = resizeRoom(layout, 20, 16);
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) {
      expect(blocked.minWidthCells).toBe(40);
      expect(blocked.minHeightCells).toBe(28);
      expect(blocked.error).toContain('20.0 m × 14.0 m');
    }

    // Expanding Preset A succeeds cleanly.
    const expanded = resizeRoom(layout, 44, 30);
    expect(expanded.ok).toBe(true);
    if (expanded.ok) {
      expect(expanded.layout.room.widthCells).toBe(44);
      expect(expanded.layout.room.heightCells).toBe(30);
      expect(validateLayout(expanded.layout)).toEqual(expanded.layout);
    }

    // Blank Venue (30x20, doors at offset 13 w=3 -> minW 17, outlets at offset 10 -> minH 12) can shrink to 20x14, not 16x12.
    const blank = presetC();
    expect(resizeRoom(blank, 20, 14).ok).toBe(true);
    expect(resizeRoom(blank, 16, 12).ok).toBe(false);
  });

  it('TC-17 enforces 1-cell door corner margin and rejects overlapping doors', () => {
    const layout = presetC(); // 30x20, North exit at offset 13 w=3
    expect(clampDoorOffset(layout.room, 'N', 3, 0)).toBe(1);
    expect(clampDoorOffset(layout.room, 'N', 3, 27)).toBe(26);
    expect(clampDoorOffset(layout.room, 'W', 3, 0)).toBe(1);
    expect(clampDoorOffset(layout.room, 'W', 3, 17)).toBe(16);

    // Corner offsets 0 and wallLen - w are rejected.
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 0, widthCells: 3 })).toBe(false);
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 27, widthCells: 3 })).toBe(false);
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 1, widthCells: 3 })).toBe(true);

    // Overlapping an existing door on the same wall is rejected; adjacent non-overlapping is allowed.
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 12, widthCells: 3 })).toBe(false);
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 15, widthCells: 3 })).toBe(false);
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 16, widthCells: 3 })).toBe(true);
    expect(canPlaceDoor(layout, { wall: 'N', offsetCells: 13, widthCells: 3 }, 'north-exit')).toBe(true);

    // A NaN offset has no valid clamped position, so the helper refuses it.
    expect(clampDoorOffset(layout.room, 'N', 3, Number.NaN)).toBeNull();
    expect(clampDoorOffset(layout.room, 'N', 3, Number.POSITIVE_INFINITY)).toBe(26);
    expect(clampDoorOffset(layout.room, 'N', 3, Number.NEGATIVE_INFINITY)).toBe(1);

    // validateLayout rejects corner doors and overlapping same-wall doors.
    const cornerDoor = presetC();
    cornerDoor.doors[0].offsetCells = 0;
    expect(validateLayout(cornerDoor)).toBeNull();

    const overlappingDoor = presetC();
    overlappingDoor.doors.push({ id: 'extra-exit', label: 'Extra', kind: 'fire_exit', wall: 'N', offsetCells: 14, widthCells: 3 });
    expect(validateLayout(overlappingDoor)).toBeNull();
  });

  it('TC-21 preserves undo and redo across a preset switch', () => {
    let history = createHistory(presetA());
    // Edit Preset A
    history = historyReducer(history, {
      type: 'edit',
      update: current => moveSolid(current, 'book-swap', 9, 6) ?? current,
    });
    const editedA = history.present;
    expect(editedA.presetId).toBe('A');

    // Switch to Preset B
    const b = presetB();
    history = historyReducer(history, { type: 'edit', update: () => b });
    expect(history.present).toEqual(b);
    expect(history.present.presetId).toBe('B');

    // Undo restores edited Preset A
    history = historyReducer(history, { type: 'undo' });
    expect(history.present).toEqual(editedA);
    expect(history.present.booths.find(booth => booth.id === 'book-swap')?.x).toBe(9);

    // Redo restores Preset B
    history = historyReducer(history, { type: 'redo' });
    expect(history.present).toEqual(b);
  });

  it('handles outlet reassignment, missing-item deletes, and empty-room resize bounds cleanly', () => {
    const gym = presetA();
    // Reassign kettle to Outlet C succeeds and updates load.
    const moved = reassignApplianceOutlet(gym, 'gym-kettle', 'outlet-c');
    expect(moved).not.toBe(gym);
    expect(moved.appliances.find(item => item.id === 'gym-kettle')?.outletId).toBe('outlet-c');

    // No-op reassignment or invalid outlet/appliance returns same reference (no extra history step).
    expect(reassignApplianceOutlet(moved, 'gym-kettle', 'outlet-c')).toBe(moved);
    expect(reassignApplianceOutlet(moved, 'gym-kettle', 'missing-outlet')).toBe(moved);
    expect(reassignApplianceOutlet(moved, 'missing-app', 'outlet-c')).toBe(moved);

    // Deleting missing entities returns same reference; deleting an existing obstacle removes only that obstacle.
    expect(deleteBooth(gym, 'missing')).toBe(gym);
    expect(deleteObstacle(gym, 'missing')).toBe(gym);
    expect(deleteOutlet(gym, 'missing')).toBe(gym);
    const withoutPillar = deleteObstacle(gym, 'pillar');
    expect(withoutPillar.obstacles.some(item => item.id === 'pillar')).toBe(false);
    expect(withoutPillar.obstacles).toHaveLength(gym.obstacles.length - 1);

    // Empty layout resized below minimum reports range error instead of occupied-items error.
    const empty = { ...presetC(), doors: [], outlets: [] };
    const tooSmall = resizeRoom(empty, 10, 10);
    expect(tooSmall.ok).toBe(false);
    if (!tooSmall.ok) expect(tooSmall.error).toContain('Room size must stay between');

    const zeroWidth = resizeRoom(gym, 0, 28);
    expect(zeroWidth.ok).toBe(false);
    if (!zeroWidth.ok) expect(zeroWidth.error).toContain('Room size must stay between');

    expect(resizeRoom(empty, 16, 12).ok).toBe(true);
    expect(resizeRoom(empty, 60, 40).ok).toBe(true);
    expect(resizeRoom(empty, 61, 40).ok).toBe(false);

    // Breaker amp validation matches schema checks.
    expect(isValidBreakerAmps(15)).toBe(true);
    expect(isValidBreakerAmps(0)).toBe(false);
    expect(isValidBreakerAmps(-5)).toBe(false);
    expect(isValidBreakerAmps(Number.NaN)).toBe(false);
    expect(isValidBreakerAmps(Number.POSITIVE_INFINITY)).toBe(false);
  });
});

describe('modeled electrical import bounds', () => {
  it('TC-28 accepts wattage and breaker ratings inside the modeled range', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 12, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    layout.appliances = [
      { id: 'amp', boothId: 'desk', outletId: 'outlet-east', applianceName: 'Amp', watts: maxApplianceWatts },
    ];
    expect(validateLayout(layout)).not.toBeNull();
    expect(importLayoutFromJson(exportLayoutToJson(layout))).not.toBeNull();
    expect(decodeLayoutFromHash(encodeLayoutToHash(layout))).not.toBeNull();

    const rated = presetC();
    rated.outlets[0].breakerAmps = maxBreakerAmps;
    expect(validateLayout(rated)).not.toBeNull();
    expect(isValidBreakerAmps(minBreakerAmps)).toBe(true);
    expect(isValidBreakerAmps(maxBreakerAmps)).toBe(true);
  });

  it('TC-28 refuses wattage and breaker ratings outside the modeled range', () => {
    const layout = presetC();
    layout.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 12, y: 4, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    layout.appliances = [
      { id: 'amp', boothId: 'desk', outletId: 'outlet-east', applianceName: 'Amp', watts: maxApplianceWatts + 1 },
    ];
    expect(validateLayout(layout)).toBeNull();
    expect(importLayoutFromJson(exportLayoutToJson(layout))).toBeNull();
    expect(decodeLayoutFromHash(encodeLayoutToHash(layout))).toBeNull();

    const zeroAmps = presetC();
    zeroAmps.outlets[0].breakerAmps = 0;
    expect(validateLayout(zeroAmps)).toBeNull();

    const hugeAmps = presetC();
    hugeAmps.outlets[0].breakerAmps = maxBreakerAmps + 1;
    expect(validateLayout(hugeAmps)).toBeNull();

    const subMinimumAmps = presetC();
    subMinimumAmps.outlets[0].breakerAmps = minBreakerAmps - 0.5;
    expect(validateLayout(subMinimumAmps)).toBeNull();
    expect(isValidBreakerAmps(minBreakerAmps - 0.5)).toBe(false);
    expect(isValidBreakerAmps(maxBreakerAmps + 1)).toBe(false);

    const room = presetC();
    room.room.defaultBreakerAmps = 0;
    expect(validateLayout(room)).toBeNull();
    room.room.defaultBreakerAmps = maxBreakerAmps + 1;
    expect(validateLayout(room)).toBeNull();
  });
});

describe('imported layout resource bounds', () => {
  const bigRoom = { ...presetC().room, widthCells: maxRoomWidthCells, heightCells: maxRoomHeightCells };

  // A grid of 1x1 cells, so a list this long never overlaps itself.
  function boothList(count: number) {
    return Array.from({ length: count }, (_, index) => ({
      id: `booth-${index}`,
      name: `Booth ${index}`,
      category: 'Info' as const,
      x: index % maxRoomWidthCells,
      y: Math.floor(index / maxRoomWidthCells),
      widthCells: 1,
      heightCells: 1,
      rotationDeg: 0 as const,
    }));
  }

  // The largest room holds 58 doors on each 60-cell wall and 38 on each 40-cell wall.
  function doorList(count: number) {
    const slots: Array<{ wall: 'N' | 'S' | 'E' | 'W'; offsetCells: number }> = [];
    for (const wall of ['N', 'S'] as const) {
      for (let offset = 1; offset <= maxRoomWidthCells - 2; offset++) slots.push({ wall, offsetCells: offset });
    }
    for (const wall of ['E', 'W'] as const) {
      for (let offset = 1; offset <= maxRoomHeightCells - 2; offset++) slots.push({ wall, offsetCells: offset });
    }
    return slots.slice(0, count).map((slot, index) => ({
      id: `door-${index}`, label: `Door ${index}`, kind: 'entrance' as const,
      wall: slot.wall, offsetCells: slot.offsetCells, widthCells: 1,
    }));
  }

  // Outlets may share a wall offset, so only the count bounds this list.
  function outletList(count: number) {
    const slots: Array<{ wall: 'N' | 'S' | 'E' | 'W'; offsetCells: number }> = [];
    for (const wall of ['N', 'S'] as const) {
      for (let offset = 0; offset < maxRoomWidthCells; offset++) slots.push({ wall, offsetCells: offset });
    }
    for (const wall of ['E', 'W'] as const) {
      for (let offset = 0; offset < maxRoomHeightCells; offset++) slots.push({ wall, offsetCells: offset });
    }
    return Array.from({ length: count }, (_, index) => {
      const slot = slots[index % slots.length];
      return {
        id: `outlet-${index}`, label: `Outlet ${index}`, wall: slot.wall, offsetCells: slot.offsetCells, breakerAmps: null,
      };
    });
  }

  it('TC-29 refuses an imported layout with more booths or obstacles than the editor bounds', () => {
    const base = { ...presetC(), room: bigRoom };

    expect(validateLayout({ ...base, booths: boothList(maxImportedBooths) })).not.toBeNull();
    expect(validateLayout({ ...base, booths: boothList(maxImportedBooths + 1) })).toBeNull();
    expect(importLayoutFromJson(exportLayoutToJson({ ...base, booths: boothList(maxImportedBooths + 1) }))).toBeNull();

    const obstacles = boothList(maxImportedObstacles).map((booth, index) => ({
      id: `obstacle-${index}`, label: `Obstacle ${index}`,
      x: booth.x, y: booth.y, widthCells: 1, heightCells: 1,
    }));
    expect(validateLayout({ ...base, obstacles })).not.toBeNull();
    expect(validateLayout({ ...base, obstacles: [...obstacles, ...boothList(1).map((booth, index) => ({
      id: `extra-obstacle-${index}`, label: 'Extra Obstacle', x: booth.x, y: booth.y, widthCells: 1, heightCells: 1,
    }))] })).toBeNull();
  });

  it('TC-29 refuses an imported layout with more doors, outlets or appliances than the editor bounds', () => {
    const base = { ...presetC(), room: bigRoom };
    const doors = doorList(192);
    expect(doors).toHaveLength(192);
    expect(validateLayout({ ...base, doors })).not.toBeNull();
    expect(validateLayout({ ...base, doors: [...doors, ...doors.slice(0, maxImportedDoors + 1 - 192)] })).toBeNull();

    const outlets = outletList(maxImportedOutlets);
    expect(validateLayout({ ...base, outlets })).not.toBeNull();
    expect(validateLayout({ ...base, outlets: outletList(maxImportedOutlets + 1) })).toBeNull();

    const applianceList = (count: number) => Array.from({ length: count }, (_, index) => ({
      id: `app-${index}`, boothId: 'robotics', outletId: 'outlet-a', applianceName: 'Amp', watts: 10,
    }));
    const withAppliances = { ...presetA(), appliances: applianceList(maxImportedAppliances) };
    expect(validateLayout(withAppliances)).not.toBeNull();
    expect(validateLayout({ ...withAppliances, appliances: applianceList(maxImportedAppliances + 1) })).toBeNull();
  });

  it('TC-29 refuses an imported name or label that is too long to draw on the plan', () => {
    const layout = presetA();
    const tooLong = 'B'.repeat(maxImportedLabelLength + 1);
    const atLimit = 'B'.repeat(maxImportedLabelLength);

    expect(validateLayout({ ...layout, booths: layout.booths.map(booth => booth.id === 'robotics' ? { ...booth, name: atLimit } : booth) })).not.toBeNull();
    expect(validateLayout({ ...layout, booths: layout.booths.map(booth => booth.id === 'robotics' ? { ...booth, name: tooLong } : booth) })).toBeNull();
    expect(validateLayout({ ...layout, obstacles: layout.obstacles.map(obstacle => ({ ...obstacle, label: tooLong })) })).toBeNull();
    expect(validateLayout({ ...layout, outlets: layout.outlets.map(outlet => ({ ...outlet, label: tooLong })) })).toBeNull();
    expect(validateLayout({ ...layout, doors: layout.doors.map(door => ({ ...door, label: tooLong })) })).toBeNull();
    expect(validateLayout({ ...layout, appliances: layout.appliances.map(appliance => ({ ...appliance, applianceName: tooLong })) })).toBeNull();

    const renamed = { ...layout, booths: layout.booths.map(booth => booth.id === 'robotics' ? { ...booth, name: tooLong } : booth) };
    expect(importLayoutFromJson(exportLayoutToJson(renamed))).toBeNull();
    expect(decodeLayoutFromHash(encodeLayoutToHash(renamed))).toBeNull();
  });

  it('TC-29 refuses an oversized import file before it is read', async () => {
    const accepted = await importLayoutFile(new File([exportLayoutToJson(presetA())], 'layout.json', { type: 'application/json' }));
    expect(accepted.ok).toBe(true);
    if (accepted.ok) expect(accepted.layout).toEqual(presetA());

    const huge = await importLayoutFile(new File([new Uint8Array(maxImportFileBytes + 1)], 'huge.json', { type: 'application/json' }));
    expect(huge.ok).toBe(false);
    if (!huge.ok) expect(huge.error).toContain('KB');

    const broken = await importLayoutFile(new File(['{not json'], 'broken.json', { type: 'application/json' }));
    expect(broken.ok).toBe(false);
    if (!broken.ok) expect(broken.error).toContain('valid ClearFloor layout');
  });
});

describe('imported string bounds', () => {
  /** Every string that reaches the app from an imported layout. */
  function everyString(value: unknown): string[] {
    if (typeof value === 'string') return [value];
    if (Array.isArray(value)) return value.flatMap(everyString);
    if (value && typeof value === 'object') return Object.values(value).flatMap(everyString);
    return [];
  }

  it('rejects an imported venue title that is empty or longer than the import limit', () => {
    const layout = presetA();

    expect(validateLayout({ ...layout, title: '' })).toBeNull();
    expect(validateLayout({ ...layout, title: 'T'.repeat(maxImportedTitleLength) })).not.toBeNull();
    expect(validateLayout({ ...layout, title: 'T'.repeat(maxImportedTitleLength + 1) })).toBeNull();

    const overlong = { ...layout, title: 'T'.repeat(maxImportedTitleLength + 1) };
    expect(importLayoutFromJson(JSON.stringify(overlong))).toBeNull();
    expect(decodeLayoutFromHash(encodeLayoutToHash(overlong))).toBeNull();
  });

  it('rejects an imported preset id that is empty or longer than the import limit', () => {
    const layout = presetA();

    expect(validateLayout({ ...layout, presetId: '' })).toBeNull();
    expect(validateLayout({ ...layout, presetId: 'P'.repeat(maxImportedPresetIdLength) })).not.toBeNull();
    expect(validateLayout({ ...layout, presetId: 'P'.repeat(maxImportedPresetIdLength + 1) })).toBeNull();
  });

  it('rejects an imported item id that is longer than the import limit', () => {
    const layout = presetA();
    const longId = 'i'.repeat(maxImportedIdLength + 1);

    // An obstacle id is referenced by nothing, so only the id limit can reject this layout.
    expect(validateLayout({ ...layout, obstacles: [{ ...layout.obstacles[0], id: longId }] })).toBeNull();
    expect(validateLayout({
      ...layout,
      obstacles: [{ ...layout.obstacles[0], id: 'i'.repeat(maxImportedIdLength) }],
    })).not.toBeNull();

    // A booth id is referenced by its appliances, so both are renamed together.
    const renamed = {
      ...layout,
      booths: layout.booths.map(booth => ({ ...booth, id: booth.id + longId })),
      appliances: layout.appliances.map(appliance => ({ ...appliance, boothId: appliance.boothId + longId })),
    };
    expect(validateLayout(renamed)).toBeNull();
  });

  it('keeps every string in an accepted layout short enough to draw', () => {
    const accepted = validateLayout(presetA())!;
    const strings = everyString(accepted);
    expect(strings.length).toBeGreaterThan(20);
    for (const value of strings) {
      expect(value.length).toBeLessThanOrEqual(maxImportedLabelLength);
    }
  });
});

describe('editor layout and the printed packet layout', () => {
  it('applies a drag preview to the editor layout but not to the committed layout', () => {
    const committed = presetA();
    const booth = committed.booths[0];
    const preview = { valid: { ...booth, x: booth.x + 2 }, invalid: null };

    // The printed packet describes the committed layout, so a drag preview must not reach it.
    expect(editorLayout(committed, null)).toBe(committed);

    const editing = editorLayout(committed, preview);
    expect(editing.booths[0].x).toBe(booth.x + 2);
    expect(committed.booths[0].x).toBe(booth.x);
  });

  it('keeps the previewed booth at the previewed position for the whole drag', () => {
    const committed = presetA();
    const booth = committed.booths.find(item => item.id === 'book-swap')!;
    const preview = { valid: { ...booth, x: 9, y: 6 }, invalid: null };

    const editing = editorLayout(committed, preview);
    const moved = editing.booths.find(item => item.id === 'book-swap')!;
    expect(moved.x).toBe(9);
    expect(moved.y).toBe(6);
    expect(committed.booths.find(item => item.id === 'book-swap')!.x).toBe(booth.x);
  });
});
