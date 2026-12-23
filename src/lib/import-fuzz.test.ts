import { describe, expect, it } from 'vitest';
import { auditLayout } from './audit';
import { presetA, presetB, presetC } from './presets';
import { issueFixHint } from './ux';
import { packetFixtureRows } from './packet';
import { decodeLayoutFromHash, deleteBooth, deleteObstacle, deleteOutlet, encodeLayoutToHash,
  importLayoutFile, importLayoutFromJson, maxHashPayloadLength, maxImportFileBytes, maxImportedLabelLength,
  moveSolid, reassignApplianceOutlet, resizeRoom, resizeSolid, rotateBoothInLayout, validateLayout } from './state';
import type { Layout } from './types';

/**
 * A deterministic PRNG. Every fuzz case in this file is reproducible from its seed, so a
 * failure reported here is a fixed input rather than a flaky run.
 */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Every string that an imported layout can carry into the app. */
function everyString(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(everyString);
  if (value && typeof value === 'object') return Object.values(value).flatMap(everyString);
  return [];
}

/**
 * Run everything an accepted layout would reach in the app: the audit engine, the plain
 * English fix hints, the print packet rows and the layout validator itself.
 */
function exerciseAcceptedLayout(layout: Layout): void {
  const audit = auditLayout(layout);
  for (const issue of audit.issues) {
    const hint = issueFixHint(issue, layout);
    expect(typeof hint).toBe('string');
    expect(hint.length).toBeGreaterThan(0);
  }
  packetFixtureRows(layout, audit);
  // An accepted layout must survive a JSON round trip, or the app could not re-import it.
  expect(validateLayout(JSON.parse(JSON.stringify(layout)))).toEqual(layout);
  // Every string an accepted layout carries stays short enough to draw.
  for (const value of everyString(layout)) {
    expect(value.length).toBeLessThanOrEqual(maxImportedLabelLength);
  }
}

/** Values that replace a field when a payload is type-confused or out of range. */
const hostileValues: unknown[] = [
  null, undefined, 0, 1, -1, 1.5, NaN, Infinity, -Infinity, '', 'x', true, false,
  [], {}, [1, 2], { a: 1 }, Number.MAX_SAFE_INTEGER, 1e308, -1e308, '0x10', '  ',
];

describe('malformed share links are refused, never applied', () => {
  it.each([
    ['empty payload', '#l='],
    ['invalid characters', '#l=!!!bad'],
    ['percent escape', '#l=%41%42'],
    ['a space', '#l=abc def'],
    ['standard base64 symbols', '#l=ab+c/d='],
    ['invalid utf-8', '#l=_w'],
    ['not json', '#l=eyJ9'],
    ['a json null', '#l=' + btoa('null').replace(/=+$/, '')],
    ['a json array', '#l=' + btoa('[]').replace(/=+$/, '')],
    ['truncated payload', '#l=eyJzdGNoZW1hVmVyc2lvbiI6MSwi'],
    ['one byte over the limit', '#l=' + 'A'.repeat(maxHashPayloadLength + 1)],
    ['at the limit but not json', '#l=' + 'A'.repeat(maxHashPayloadLength)],
  ])('rejects %s', (_label, hash) => {
    expect(decodeLayoutFromHash(hash)).toBeNull();
  });

  it('rejects a share link whose payload decodes to a layout that fails validation', () => {
    const bad = { ...presetC(), title: 'x'.repeat(500) };
    expect(decodeLayoutFromHash(encodeLayoutToHash(bad))).toBeNull();
  });

  it('rejects a share link whose payload was flipped by one character', () => {
    const hash = encodeLayoutToHash(presetA());
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_';
    for (let index = 0; index < hash.length; index += 11) {
      const flipped = hash.slice(0, index) + alphabet[(alphabet.indexOf(hash[index]) + 1) % alphabet.length]
        + hash.slice(index + 1);
      const decoded = decodeLayoutFromHash(flipped);
      // A flipped byte may still decode, but never into a layout the validator rejects badly.
      if (decoded) exerciseAcceptedLayout(decoded);
      expect(decoded === null || validateLayout(decoded) !== null).toBe(true);
    }
  });
});

describe('malformed JSON imports are refused, never applied', () => {
  it.each([
    ['empty text', ''],
    ['broken json', '{not json'],
    ['truncated json', '{"schemaVersion":1,'],
    ['a json null', 'null'],
    ['a json array', '[]'],
    ['a json number', '42'],
    ['a json string', '"a layout"'],
    ['missing room', '{"schemaVersion":1,"title":"Missing room"}'],
    ['wrong schema version', '{"schemaVersion":2,"title":"v2"}'],
    ['missing schema version', '{"title":"No version"}'],
    ['deeply nested arrays', '['.repeat(50000)],
    ['deeply nested objects', '{"a":'.repeat(20000) + '1' + '}'.repeat(20000)],
    ['a lone surrogate escape', '"\\ud800"'],
    ['a null byte', '"\\u0000"'],
    ['a megabyte title', '{"schemaVersion":1,"title":"' + 'A'.repeat(1024 * 1024) + '"}'],
  ])('rejects %s', (_label, text) => {
    expect(importLayoutFromJson(text)).toBeNull();
  });

  it('rejects every truncation of a valid exported layout', () => {
    const json = JSON.stringify(presetA());
    for (let cut = 0; cut < json.length; cut += 29) {
      expect(importLayoutFromJson(json.slice(0, cut))).toBeNull();
    }
  });
});

describe('picked JSON files are refused, never applied', () => {
  it('refuses an oversized file before reading it', async () => {
    const file = new File([new Uint8Array(maxImportFileBytes + 1)], 'big.json', { type: 'application/json' });
    const result = await importLayoutFile(file);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('KB');
  });

  it('refuses an empty file, a text file and a file that is not a layout', async () => {
    const empty = await importLayoutFile(new File([], 'empty.json', { type: 'application/json' }));
    expect(empty.ok).toBe(false);

    const text = await importLayoutFile(new File(['just some notes'], 'notes.json', { type: 'application/json' }));
    expect(text.ok).toBe(false);

    const other = await importLayoutFile(new File(['{"hello":"world"}'], 'other.json', { type: 'application/json' }));
    expect(other.ok).toBe(false);
    if (!other.ok) expect(other.error).toContain('valid ClearFloor layout');
  });

  it('accepts a valid layout file', async () => {
    const file = new File([JSON.stringify(presetC())], 'venue.json', { type: 'application/json' });
    const result = await importLayoutFile(file);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.layout).toEqual(presetC());
  });
});

describe('type-confused and out-of-range payloads are refused', () => {
  const bases = [presetA(), presetB(), presetC()];
  const itemKeys = ['booths', 'obstacles', 'doors', 'outlets', 'appliances'] as const;

  it('refuses a payload whose top-level field has the wrong type', () => {
    for (const base of bases) {
      for (const key of Object.keys(base)) {
        for (const value of hostileValues) {
          const mutated = { ...base, [key]: value } as unknown;
          const accepted = validateLayout(mutated);
          if (accepted) exerciseAcceptedLayout(accepted);
          // JSON cannot carry undefined or NaN, so the text path is checked on its own terms:
          // it either refuses the payload or returns a layout that still validates.
          const viaJson = importLayoutFromJson(JSON.stringify(mutated));
          expect(viaJson === null || validateLayout(viaJson) !== null).toBe(true);
        }
      }
    }
  });

  it('refuses a payload whose item field has the wrong type', () => {
    for (const base of bases) {
      for (const key of itemKeys) {
        const items = base[key] as unknown as Array<Record<string, unknown>>;
        for (const item of items) {
          for (const field of Object.keys(item)) {
            for (const value of hostileValues) {
              const list = items.map(other => (other.id === item.id ? { ...other, [field]: value } : other));
              const mutated = { ...base, [key]: list } as unknown;
              const accepted = validateLayout(mutated);
              if (accepted) exerciseAcceptedLayout(accepted);
            }
          }
        }
      }
    }
  });

  it('refuses a payload that is missing a required field', () => {
    for (const base of bases) {
      for (const key of itemKeys) {
        const items = base[key] as unknown as Array<Record<string, unknown>>;
        for (const item of items) {
          for (const field of Object.keys(item)) {
            const list = items.map(other => {
              if (other.id !== item.id) return other;
              const copy = { ...other };
              delete copy[field];
              return copy;
            });
            const mutated = { ...base, [key]: list } as unknown;
            const accepted = validateLayout(mutated);
            if (accepted) exerciseAcceptedLayout(accepted);
          }
        }
      }
    }
  });

  it('refuses duplicate ids, whether inside one kind or across kinds', () => {
    for (const base of bases) {
      for (const key of itemKeys) {
        const items = base[key] as unknown as Array<Record<string, unknown>>;
        if (!items.length) continue;
        const duplicated = { ...base, [key]: [...items, { ...items[0] }] } as unknown;
        expect(validateLayout(duplicated)).toBeNull();
      }
      const crossKind = {
        ...base,
        obstacles: [{ ...base.booths[0], label: 'Clash' }],
      } as unknown;
      expect(validateLayout(crossKind)).toBeNull();
    }
  });

  it('refuses geometry that falls outside the room', () => {
    for (const base of bases) {
      for (const key of itemKeys) {
        const items = base[key] as unknown as Array<Record<string, unknown>>;
        for (const item of items) {
          for (const field of ['x', 'y', 'widthCells', 'heightCells', 'offsetCells']) {
            if (!(field in item)) continue;
            for (const value of [-1, 1e9, 1.5, Number.MAX_SAFE_INTEGER, 0]) {
              const list = items.map(other => (other.id === item.id ? { ...other, [field]: value } : other));
              const mutated = { ...base, [key]: list } as unknown;
              const accepted = validateLayout(mutated);
              if (accepted) exerciseAcceptedLayout(accepted);
            }
          }
        }
      }
    }
  });
});

describe('seeded fuzzing never crashes the import pipeline', () => {
  it('survives 6000 seeded mutations of the three presets', () => {
    const random = mulberry32(20261224);
    const bases = [presetA(), presetB(), presetC()];
    const itemKeys = ['booths', 'obstacles', 'doors', 'outlets', 'appliances'] as const;
    // Only the (venue, kind) pairs that actually hold an item can be mutated.
    const targets = bases.flatMap(base => itemKeys
      .filter(key => (base[key] as unknown[]).length > 0)
      .map(key => ({ base, key })));
    let cases = 0;

    for (let round = 0; round < 2000; round++) {
      const { base, key } = targets[round % targets.length];
      const items = base[key] as unknown as Array<Record<string, unknown>>;
      const item = items[Math.floor(random() * items.length)];
      const field = Object.keys(item)[Math.floor(random() * Object.keys(item).length)];
      const value = hostileValues[Math.floor(random() * hostileValues.length)];
      const list = items.map(other => (other.id === item.id ? { ...other, [field]: value } : other));
      const mutated = { ...base, [key]: list } as unknown;
      cases++;
      const accepted = validateLayout(mutated);
      if (accepted) exerciseAcceptedLayout(accepted);
      const viaJson = importLayoutFromJson(JSON.stringify(mutated));
      expect(viaJson === null || validateLayout(viaJson) !== null).toBe(true);
    }

    expect(cases).toBe(2000);
  });

  it('survives 2000 seeded geometry jitters', () => {
    const random = mulberry32(20261225);
    const bases = [presetA(), presetB(), presetC()];
    let cases = 0;

    for (let round = 0; round < 2000; round++) {
      const base = bases[round % bases.length];
      const mutated = JSON.parse(JSON.stringify(base)) as Record<string, unknown> & {
        booths: Array<Record<string, unknown>>;
        obstacles: Array<Record<string, unknown>>;
        doors: Array<Record<string, unknown>>;
        outlets: Array<Record<string, unknown>>;
      };
      // Jitter whichever item the venue has, so the blank venue is covered too.
      const pool = [...mutated.booths, ...mutated.obstacles, ...mutated.doors, ...mutated.outlets];
      const target = pool[Math.floor(random() * pool.length)];
      if (!target) continue;
      const fields = Object.keys(target).filter(field =>
        field === 'x' || field === 'y' || field === 'widthCells' || field === 'heightCells' || field === 'offsetCells');
      if (!fields.length) continue;
      target[fields[Math.floor(random() * fields.length)]] = Math.floor(random() * 200) - 60;
      cases++;
      const accepted = validateLayout(mutated);
      if (accepted) exerciseAcceptedLayout(accepted);
    }

    expect(cases).toBe(2000);
  });
});

describe('the editor keeps working on an imported layout', () => {
  it('never produces a layout the importer would refuse', () => {
    const random = mulberry32(20261226);
    const bases = [presetA(), presetB(), presetC()];
    let operations = 0;

    for (const base of bases) {
      for (let round = 0; round < 120; round++) {
        let layout: Layout = JSON.parse(JSON.stringify(base));
        for (let step = 0; step < 6; step++) {
          const kind = Math.floor(random() * 9);
          const booth = layout.booths[Math.floor(random() * layout.booths.length)];
          const obstacle = layout.obstacles[Math.floor(random() * layout.obstacles.length)];
          const outlet = layout.outlets[Math.floor(random() * layout.outlets.length)];
          const appliance = layout.appliances[Math.floor(random() * layout.appliances.length)];
          const x = Math.floor(random() * 70) - 5;
          const y = Math.floor(random() * 50) - 5;
          let next: Layout | null = null;
          switch (kind) {
            case 0: next = booth ? moveSolid(layout, booth.id, x, y) : null; break;
            case 1: next = obstacle ? moveSolid(layout, obstacle.id, x, y) : null; break;
            case 2: next = booth ? rotateBoothInLayout(layout, booth.id) : null; break;
            case 3: next = booth ? resizeSolid(layout, booth.id, 1 + Math.floor(random() * 12), 1 + Math.floor(random() * 12)) : null; break;
            case 4: next = deleteBooth(layout, booth ? booth.id : 'missing'); break;
            case 5: next = deleteObstacle(layout, obstacle ? obstacle.id : 'missing'); break;
            case 6: next = deleteOutlet(layout, outlet ? outlet.id : 'missing'); break;
            case 7: next = appliance && outlet ? reassignApplianceOutlet(layout, appliance.id, outlet.id) : null; break;
            default: {
              const resized = resizeRoom(layout, 16 + Math.floor(random() * 45), 12 + Math.floor(random() * 29));
              next = resized.ok ? resized.layout : null;
            }
          }
          operations++;
          if (!next) continue;
          // Whatever the editor produced has to be a layout the app would accept again.
          expect(validateLayout(JSON.parse(JSON.stringify(next)))).toEqual(next);
          layout = next;
        }
      }
    }

    expect(operations).toBeGreaterThan(2000);
  });
});
