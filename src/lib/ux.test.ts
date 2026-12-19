import { describe, expect, it } from 'vitest';
import { auditLayout } from './audit';
import { presetA, presetB, presetC } from './presets';
import {
  facingLabel, isEditableElement, issueFixHint, loadBandLabel, loadBandSymbol, resolveShortcut, severityLabel,
} from './ux';

const baseKey = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

describe('keyboard shortcut resolution (TC-23)', () => {
  it('resolves arrow nudges, rotate, delete, and escape when a solid is selected', () => {
    const ctx = { hasSelection: true, isEditableTarget: false };
    expect(resolveShortcut({ ...baseKey, key: 'ArrowUp' }, ctx)).toEqual({ type: 'nudge', dx: 0, dy: -1 });
    expect(resolveShortcut({ ...baseKey, key: 'ArrowDown' }, ctx)).toEqual({ type: 'nudge', dx: 0, dy: 1 });
    expect(resolveShortcut({ ...baseKey, key: 'ArrowLeft' }, ctx)).toEqual({ type: 'nudge', dx: -1, dy: 0 });
    expect(resolveShortcut({ ...baseKey, key: 'ArrowRight' }, ctx)).toEqual({ type: 'nudge', dx: 1, dy: 0 });
    expect(resolveShortcut({ ...baseKey, key: 'r' }, ctx)).toEqual({ type: 'rotate' });
    expect(resolveShortcut({ ...baseKey, key: 'R' }, ctx)).toEqual({ type: 'rotate' });
    expect(resolveShortcut({ ...baseKey, key: 'Delete' }, ctx)).toEqual({ type: 'delete' });
    expect(resolveShortcut({ ...baseKey, key: 'Backspace' }, ctx)).toEqual({ type: 'delete' });
    expect(resolveShortcut({ ...baseKey, key: 'Escape' }, ctx)).toEqual({ type: 'deselect' });
  });

  it('ignores selection-only shortcuts when nothing is selected, while keeping undo/redo/esc active', () => {
    const ctx = { hasSelection: false, isEditableTarget: false };
    expect(resolveShortcut({ ...baseKey, key: 'ArrowRight' }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'r' }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'Delete' }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'Backspace' }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'Escape' }, ctx)).toEqual({ type: 'deselect' });
    expect(resolveShortcut({ ...baseKey, key: 'z', ctrlKey: true }, ctx)).toEqual({ type: 'undo' });
  });

  it('resolves Ctrl/Cmd+Z undo and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redo without hijacking Ctrl+R', () => {
    const ctx = { hasSelection: true, isEditableTarget: false };
    expect(resolveShortcut({ ...baseKey, key: 'z', ctrlKey: true }, ctx)).toEqual({ type: 'undo' });
    expect(resolveShortcut({ ...baseKey, key: 'z', metaKey: true }, ctx)).toEqual({ type: 'undo' });
    expect(resolveShortcut({ ...baseKey, key: 'Z', ctrlKey: true, shiftKey: true }, ctx)).toEqual({ type: 'redo' });
    expect(resolveShortcut({ ...baseKey, key: 'z', metaKey: true, shiftKey: true }, ctx)).toEqual({ type: 'redo' });
    expect(resolveShortcut({ ...baseKey, key: 'y', ctrlKey: true }, ctx)).toEqual({ type: 'redo' });
    expect(resolveShortcut({ ...baseKey, key: 'y', metaKey: true }, ctx)).toEqual({ type: 'redo' });
    expect(resolveShortcut({ ...baseKey, key: 'r', ctrlKey: true }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'r', metaKey: true }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'ArrowLeft', altKey: true }, ctx)).toBeNull();
  });

  it('blocks all shortcuts while typing in editable controls', () => {
    const ctx = { hasSelection: true, isEditableTarget: true };
    for (const event of [
      { ...baseKey, key: 'ArrowRight' },
      { ...baseKey, key: 'r' },
      { ...baseKey, key: 'Delete' },
      { ...baseKey, key: 'Backspace' },
      { ...baseKey, key: 'Escape' },
      { ...baseKey, key: 'z', ctrlKey: true },
      { ...baseKey, key: 'y', ctrlKey: true },
    ]) {
      expect(resolveShortcut(event, ctx)).toBeNull();
    }
  });

  it('allows only Escape when a modal overlay is open', () => {
    const ctx = { hasSelection: true, isEditableTarget: false, isModalOpen: true };
    expect(resolveShortcut({ ...baseKey, key: 'Escape' }, ctx)).toEqual({ type: 'deselect' });
    expect(resolveShortcut({ ...baseKey, key: 'z', ctrlKey: true }, ctx)).toBeNull();
    expect(resolveShortcut({ ...baseKey, key: 'Delete' }, ctx)).toBeNull();
  });

  it('identifies editable DOM-like elements accurately', () => {
    expect(isEditableElement({ tagName: 'INPUT' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'TEXTAREA' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'SELECT' } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'DIV', isContentEditable: true } as unknown as EventTarget)).toBe(true);
    expect(isEditableElement({ tagName: 'BUTTON', isContentEditable: false } as unknown as EventTarget)).toBe(false);
    expect(isEditableElement({ tagName: 'g' } as unknown as EventTarget)).toBe(false);
    expect(isEditableElement(null)).toBe(false);
  });
});

describe('color-vision labels and issue fix guidance', () => {
  it('provides non-color text labels and symbols for load bands and severities', () => {
    expect(loadBandLabel('green')).toBe('OK');
    expect(loadBandLabel('amber')).toBe('High load');
    expect(loadBandLabel('red')).toBe('Overloaded');
    expect(loadBandSymbol('green')).toBe('✓');
    expect(loadBandSymbol('amber')).toBe('△');
    expect(loadBandSymbol('red')).toBe('!');
    expect(severityLabel('error')).toBe('Error');
    expect(severityLabel('warning')).toBe('Warning');
    expect(facingLabel(0)).toBe('South');
    expect(facingLabel(90)).toBe('East');
    expect(facingLabel(180)).toBe('North');
    expect(facingLabel(270)).toBe('West');
  });

  it('generates actionable plain-language fix hints for all Preset A issues', () => {
    const layout = presetA();
    const { issues } = auditLayout(layout);
    const hints = Object.fromEntries(issues.map(issue => [issue.ruleCode, issueFixHint(issue, layout)]));
    expect(hints.UNREACHABLE_BOOTH).toContain('Robotics Club');
    expect(hints.UNREACHABLE_BOOTH).toContain('1.5 m');
    expect(hints.PINCH_POINT).toContain('Book & Zine Swap');
    expect(hints.PINCH_POINT).toContain('east');
    expect(hints.PINCH_POINT).toContain('1.5 m');
    expect(hints.BREAKER_OVERLOAD).toContain('Hot Tea & Cocoa');
    expect(hints.BREAKER_OVERLOAD).toContain('Outlet C');
  });

  it('generates specific fix hints for acoustic, cord crossing, blocked exit, and wall-facing booths', () => {
    const market = presetB();
    const [acoustic] = auditLayout(market).issues;
    expect(issueFixHint(acoustic, market)).toContain('4.0 m');

    const cordLayout = presetC();
    cordLayout.booths = [
      { id: 'west', name: 'West Food', category: 'Food', x: 0, y: 8, widthCells: 4, heightCells: 4, rotationDeg: 90 },
    ];
    cordLayout.appliances = [
      { id: 'kettle', boothId: 'west', outletId: 'outlet-east', applianceName: 'Kettle', watts: 1200 },
    ];
    const [cord] = auditLayout(cordLayout).issues;
    expect(issueFixHint(cord, cordLayout)).toContain('West Food');
    expect(issueFixHint(cord, cordLayout)).toContain('Outlet East');

    const exitLayout = presetC();
    exitLayout.obstacles.push({ id: 'crate', label: 'Storage Crate', x: 13, y: 1, widthCells: 1, heightCells: 1 });
    const [blocked] = auditLayout(exitLayout).issues;
    expect(issueFixHint(blocked, exitLayout)).toContain('Storage Crate');
    expect(issueFixHint(blocked, exitLayout)).toContain('North Fire Exit');

    const wallBooth = presetC();
    wallBooth.booths = [
      { id: 'facing-wall', name: 'Wall Desk', category: 'Info', x: 4, y: 0, widthCells: 4, heightCells: 4, rotationDeg: 180 },
    ];
    const [unreachable] = auditLayout(wallBooth).issues;
    expect(issueFixHint(unreachable, wallBooth)).toContain('Rotate Wall Desk');

    const noEntrance = { ...presetC(), doors: [] };
    noEntrance.booths = [
      { id: 'solo', name: 'Solo Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [missingEntry] = auditLayout(noEntrance).issues;
    expect(issueFixHint(missingEntry, noEntrance)).toContain('Add an entrance');
  });
});
