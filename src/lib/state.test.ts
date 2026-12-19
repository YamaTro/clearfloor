import { describe, expect, it } from 'vitest';
import { presetA, presetC } from './presets';
import { decodeLayoutFromHash, deleteBooth, deleteOutlet, encodeLayoutToHash,
  exportLayoutToJson, importLayoutFromJson, validateLayout } from './state';

describe('layout state', () => {
  it('TC-10 round-trips a complete layout with UTF-8 text', () => {
    const layout = presetA();
    layout.title = 'Marché & Makers 🛠️';
    const hash = encodeLayoutToHash(layout);
    expect(hash).toMatch(/^#l=[A-Za-z0-9_-]+$/);
    expect(decodeLayoutFromHash(hash)).toEqual(layout);
    expect(importLayoutFromJson(exportLayoutToJson(layout))).toEqual(layout);
  });

  it.each([
    ['corrupted base64url', '#l=abc!'],
    ['invalid JSON', '#l=Zg'],
    ['invalid UTF-8', '#l=_w'],
    ['empty payload', '#l='],
    ['oversized payload', '#l=' + 'A'.repeat(32 * 1024 + 1)],
    ['unrelated fragment', '#other'],
  ])(
    'TC-19 rejects %s',
    (_, hash) => expect(decodeLayoutFromHash(hash)).toBeNull(),
  );

  it('TC-20 rejects another schema version in JSON and in the hash', () => {
    const older = { ...presetC(), schemaVersion: 2 };
    const json = JSON.stringify(older);
    const payload = btoa(json).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
    expect(validateLayout(older)).toBeNull();
    expect(importLayoutFromJson(json)).toBeNull();
    expect(decodeLayoutFromHash(`#l=${payload}`)).toBeNull();
  });

  it('rejects malformed geometry, ambiguous ids and dangling appliance references', () => {
    const layout = presetA();
    expect(validateLayout({ ...layout, room: { ...layout.room, widthCells: 5 } })).toBeNull();
    expect(validateLayout({ ...layout, outlets: [...layout.outlets, layout.outlets[0]] })).toBeNull();
    expect(validateLayout({ ...layout, appliances: [{ ...layout.appliances[0], outletId: 'missing' }] })).toBeNull();
    expect(importLayoutFromJson('{"schemaVersion":1,')).toBeNull();
  });

  it('removes appliances when a booth is deleted and preserves the previous layout', () => {
    const layout = presetA();
    const updated = deleteBooth(layout, 'robotics');
    expect(updated.booths.some(booth => booth.id === 'robotics')).toBe(false);
    expect(updated.appliances.map(appliance => appliance.id)).toEqual(['gym-kettle', 'griddle', 'gym-pa']);
    expect(layout.appliances).toHaveLength(5);
    expect(validateLayout(updated)).toEqual(updated);
  });

  it('removes appliance assignments when an outlet is deleted', () => {
    const layout = presetA();
    const updated = deleteOutlet(layout, 'outlet-b');
    expect(updated.outlets.some(outlet => outlet.id === 'outlet-b')).toBe(false);
    expect(updated.appliances.map(appliance => appliance.id)).toEqual(['projector', 'robotics-laptop', 'gym-pa']);
    expect(updated.booths).toEqual(layout.booths);
    expect(validateLayout(updated)).toEqual(updated);
  });
});
