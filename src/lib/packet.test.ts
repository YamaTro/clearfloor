import { describe, expect, it } from 'vitest';
import { auditLayout } from './audit';
import { issueSummary, modelAssumptions, modelLimits, packetFixtureRows, venueChecklist } from './packet';
import { presetA, presetB, presetC } from './presets';

describe('venue sign-off checklist', () => {
  it('lists the manual checks the app cannot make for the venue', () => {
    expect(venueChecklist.length).toBeGreaterThanOrEqual(6);
    const ids = venueChecklist.map(item => item.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const item of venueChecklist) {
      expect(item.label.length).toBeGreaterThan(10);
      expect(item.hint.length).toBeGreaterThan(10);
    }
    const text = venueChecklist.map(item => item.label + ' ' + item.hint).join(' ');
    expect(text).toContain('venue staff');
    expect(text).toContain('1.5 m');
  });

  it('does not claim the packet certifies the venue', () => {
    const text = [...venueChecklist.map(item => item.label + ' ' + item.hint), ...modelAssumptions, ...modelLimits]
      .join(' ')
      .toLowerCase();
    for (const overclaim of ['guarantee', 'certif', 'compliant', '100% safe', 'fully accessible']) {
      expect(text).not.toContain(overclaim);
    }
  });
});

describe('model assumptions and limits', () => {
  it('states the grid, the wheelchair footprint and the breaker model', () => {
    const text = modelAssumptions.join(' ');
    expect(text).toContain('0.5 m grid');
    expect(text).toContain('1.5 m × 1.5 m footprint');
    expect(text).toContain('breaker amps');
    expect(text).toContain('not a verified rating');
  });

  it('says the packet is a planning aid rather than a compliance check', () => {
    const text = modelLimits.join(' ');
    expect(text).toContain('not a code-compliance check');
    expect(text).toContain('venue staff');
    expect(text).toContain('not modeled');
  });
});

describe('packet fixture rows', () => {
  it('lists every door and fixed fixture with its location and size', () => {
    const layout = presetA();
    const rows = packetFixtureRows(layout, auditLayout(layout));
    expect(rows).toHaveLength(layout.doors.length + layout.obstacles.length);

    const entrance = rows.find(row => row.id === 'main-entrance')!;
    expect(entrance.kind).toBe('Door');
    expect(entrance.location).toBe('S wall (9.0 m)');
    expect(entrance.size).toBe('1.5 m wide');

    const pillar = rows.find(row => row.id === 'pillar')!;
    expect(pillar.kind).toBe('Fixed fixture');
    expect(pillar.location).toBe('10.0, 7.0 m');
    expect(pillar.size).toBe('1.0 × 1.0 m');
  });

  it('marks a blocked fire exit with its modeled issue', () => {
    const layout = presetC();
    layout.obstacles.push({ id: 'crate', label: 'Crate', x: 13, y: 1, widthCells: 1, heightCells: 1 });
    const row = packetFixtureRows(layout, auditLayout(layout)).find(item => item.id === 'north-exit')!;
    expect(row.note).toBe('Modeled issue: Fire exit is blocked');
  });

  it('marks a clear fire exit as open and reachable', () => {
    const layout = presetC();
    const row = packetFixtureRows(layout, auditLayout(layout)).find(item => item.id === 'north-exit')!;
    expect(row.note).toBe('Modeled clear zone is open and reachable');
  });

  it('reports a fixture with a modeled issue instead of a generic note', () => {
    const layout = presetA();
    const row = packetFixtureRows(layout, auditLayout(layout)).find(item => item.id === 'bleachers')!;
    expect(row.note).toBe('Modeled issue: Narrow aisle');
  });
});

describe('issue summary wording', () => {
  it('matches the wording used by the editor badge and the packet header', () => {
    expect(issueSummary(auditLayout(presetC()))).toBe('0 modeled issues');
    expect(issueSummary(auditLayout(presetB()))).toBe('1 modeled issue');
    expect(issueSummary(auditLayout(presetA()))).toBe('3 modeled issues');
  });
});
