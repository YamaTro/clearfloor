import { describe, expect, it, vi } from 'vitest';
import * as audit from './audit';
import { auditLayout } from './audit';
import { presetA, presetB, presetC } from './presets';
import { editorLayout } from './state';
import {
  addAnnouncement, canZoomIn, canZoomOut, clampZoom, clearResolvedWarning, defaultZoomLevel, deleteAnnouncement,
  doorAriaLabel, doorWidthAnnouncement, facingLabel, historyAnnouncement, isEditableElement, isPrimarySelectionPointer, isSelectionActivationKey,
  issueFixHint, issueFixHints, loadBandLabel, loadBandSymbol, markerKeyFor, moveAnnouncement, outletAriaLabel,
  outletReassignAnnouncement, presetAnnouncement, renameAnnouncement, resolveMarkerKey, resolveShortcut, rotateAnnouncement, selectionAnnouncement,
  severityLabel, solidName, solidPlacement, stepZoom, warningNotice, wrapDialogTab, zoomLevels,
} from './ux';

const baseKey = { ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

describe('keyboard shortcut resolution (TC-23)', () => {
  it('keeps editing keys off the global handler so focused controls can receive them', () => {
    const ctx = { isEditableTarget: false };
    for (const key of ['ArrowRight', 'r', 'Delete', 'Backspace']) {
      expect(resolveShortcut({ ...baseKey, key }, ctx)).toBeNull();
    }
    expect(resolveShortcut({ ...baseKey, key: 'Escape' }, ctx)).toEqual({ type: 'deselect' });
  });

  it('resolves Ctrl/Cmd+Z undo and Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y redo without hijacking Ctrl+R', () => {
    const ctx = { isEditableTarget: false };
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
    const ctx = { isEditableTarget: true };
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
    const ctx = { isEditableTarget: false, isModalOpen: true };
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

describe('keyboard commands for the focused floor-plan marker', () => {
  it('turns arrows and activation keys into movement, selection or removal for the focused solid', () => {
    expect(resolveMarkerKey({ ...baseKey, key: 'ArrowUp' }, true)).toEqual({ type: 'nudge', dx: 0, dy: -1 });
    expect(resolveMarkerKey({ ...baseKey, key: 'ArrowDown' }, true)).toEqual({ type: 'nudge', dx: 0, dy: 1 });
    expect(resolveMarkerKey({ ...baseKey, key: 'ArrowLeft' }, false)).toEqual({ type: 'nudge', dx: -1, dy: 0 });
    expect(resolveMarkerKey({ ...baseKey, key: 'ArrowRight' }, false)).toEqual({ type: 'nudge', dx: 1, dy: 0 });
    expect(resolveMarkerKey({ ...baseKey, key: 'Enter' }, true)).toEqual({ type: 'select' });
    expect(resolveMarkerKey({ ...baseKey, key: ' ' }, true)).toEqual({ type: 'select' });
    expect(resolveMarkerKey({ ...baseKey, key: 'Delete' }, true)).toEqual({ type: 'delete' });
    expect(resolveMarkerKey({ ...baseKey, key: 'Backspace' }, false)).toEqual({ type: 'delete' });
  });

  it('resizes only a focused door with unmodified brackets', () => {
    expect(resolveMarkerKey({ ...baseKey, key: '[' }, false, true)).toEqual({ type: 'door-width', step: -1 });
    expect(resolveMarkerKey({ ...baseKey, key: ']' }, false, true)).toEqual({ type: 'door-width', step: 1 });
    expect(resolveMarkerKey({ ...baseKey, key: '[' }, false)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: ']' }, true)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: ']', ctrlKey: true }, false, true)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: '[', shiftKey: true }, false, true)).toBeNull();
  });

  it('leaves Escape and modified keys to the global shortcut handler', () => {
    expect(resolveMarkerKey({ ...baseKey, key: 'Escape' }, true)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: 'r', ctrlKey: true }, true)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: 'z', metaKey: true }, true)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: 'Delete', altKey: true }, true)).toBeNull();
  });

  it('does not offer rotate for obstacles, which have no rotation', () => {
    expect(resolveMarkerKey({ ...baseKey, key: 'r' }, true)).toEqual({ type: 'rotate' });
    expect(resolveMarkerKey({ ...baseKey, key: 'r' }, false)).toBeNull();
    expect(resolveMarkerKey({ ...baseKey, key: 'R', shiftKey: true }, true)).toBeNull();
  });
});

describe('dialog keyboard navigation', () => {
  it('wraps both ends of the print controls and leaves Tab between them to the browser', () => {
    const print = Object.assign(new EventTarget(), { focus: vi.fn() });
    const close = Object.assign(new EventTarget(), { focus: vi.fn() });
    const currentTarget = { querySelectorAll: vi.fn().mockReturnValue([print, close]) };
    const preventDefault = vi.fn();
    const event = { key: 'Tab', currentTarget, preventDefault };

    wrapDialogTab({ ...event, shiftKey: false, target: print });
    wrapDialogTab({ ...event, shiftKey: true, target: close });
    wrapDialogTab({ ...event, key: 'Escape', shiftKey: false, target: close });
    expect(preventDefault).not.toHaveBeenCalled();

    wrapDialogTab({ ...event, shiftKey: false, target: close });
    expect(print.focus).toHaveBeenCalledOnce();
    wrapDialogTab({ ...event, shiftKey: true, target: print });
    expect(close.focus).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it('keeps both Tab and Shift+Tab on the audit guide’s single close button', () => {
    const close = Object.assign(new EventTarget(), { focus: vi.fn() });
    const currentTarget = { querySelectorAll: vi.fn().mockReturnValue([close]) };
    const preventDefault = vi.fn();
    const event = { key: 'Tab', target: close, currentTarget, preventDefault };

    wrapDialogTab({ ...event, shiftKey: false });
    wrapDialogTab({ ...event, shiftKey: true });
    expect(close.focus).toHaveBeenCalledTimes(2);
    expect(preventDefault).toHaveBeenCalledTimes(2);
  });

  it('still wraps focus when the focused button holds a nested element', () => {
    const print = Object.assign(new EventTarget(), { focus: vi.fn() });
    const close = Object.assign(new EventTarget(), { focus: vi.fn() });
    const icon = { closest: () => close } as unknown as EventTarget;
    const currentTarget = { querySelectorAll: vi.fn().mockReturnValue([print, close]) };
    const preventDefault = vi.fn();
    const event = { key: 'Tab', target: icon, currentTarget, preventDefault };

    wrapDialogTab({ ...event, shiftKey: false });
    expect(print.focus).toHaveBeenCalledOnce();
    expect(preventDefault).toHaveBeenCalledOnce();

    wrapDialogTab({ ...event, shiftKey: true, target: { closest: () => print } as unknown as EventTarget });
    expect(close.focus).toHaveBeenCalledOnce();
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
    expect(hints.BREAKER_OVERLOAD).toContain('Confirm spare circuit capacity with venue staff');
  });

  it('omits an exact aisle move when the landing area is occupied', () => {
    const layout = presetA();
    // The crate narrows the aisle beside Book & Zine Swap to 0.5 m.
    layout.obstacles.push({ id: 'crate', label: 'Crate', x: 12, y: 8, widthCells: 1, heightCells: 1 });
    const pinch = auditLayout(layout).issues.find(issue => issue.ruleCode === 'PINCH_POINT'
      && issue.targetIds.includes('book-swap') && issue.targetIds.includes('crate'));
    expect(pinch).toBeDefined();

    // Moving the booth 1.0 m west would land on the bleacher stack, so no exact move is promised.
    const hint = issueFixHint(pinch!, layout);
    expect(hint).toBe('Reposition Book & Zine Swap or Crate to leave a 1.5 m aisle between them.');
    expect(hint).not.toMatch(/by \d+\.\d m/);

    // With the bleachers gone the same pinch gets the exact move the editor can apply.
    const open = { ...layout, obstacles: layout.obstacles.filter(obstacle => obstacle.id !== 'bleachers') };
    const openPinch = auditLayout(open).issues.find(issue => issue.ruleCode === 'PINCH_POINT'
      && issue.targetIds.includes('book-swap') && issue.targetIds.includes('crate'));
    expect(issueFixHint(openPinch!, open)).toBe('Move Book & Zine Swap west by 1.0 m to open a 1.5 m aisle.');
  });

  it('requires venue verification for the breaker rating when no modeled outlet can take the appliance', () => {
    const layout = presetA();
    layout.room.defaultBreakerAmps = 10;
    const [overload] = auditLayout(layout).issues.filter(issue => issue.ruleCode === 'BREAKER_OVERLOAD');

    const hint = issueFixHint(overload, layout);
    expect(hint).toContain("Ask venue staff which circuit can handle Hot Tea & Cocoa's Kettle (1200 W).");
    expect(hint).toContain('Correct the modeled breaker rating only to match venue-verified capacity.');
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

    // A narrow exit is fixed by widening the opening; a room too shallow for the 3-cell
    // clear zone is not, so the hint must name the room and not the door width.
    const narrowExit = presetC();
    narrowExit.doors = narrowExit.doors.map(door => door.kind === 'fire_exit' ? { ...door, widthCells: 2 } : door);
    const [narrow] = auditLayout(narrowExit).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(narrow).toBeDefined();
    expect(issueFixHint(narrow!, narrowExit)).toContain('Widen');

    const shallowRoom = presetC();
    shallowRoom.room = { ...shallowRoom.room, heightCells: 2 };
    shallowRoom.booths = [];
    shallowRoom.obstacles = [];
    shallowRoom.outlets = [];
    shallowRoom.doors = [
      { id: 'exit', label: 'North Fire Exit', kind: 'fire_exit', wall: 'N', offsetCells: 2, widthCells: 3 },
    ];
    const [shallow] = auditLayout(shallowRoom).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(shallow).toBeDefined();
    expect(issueFixHint(shallow!, shallowRoom)).toContain('too shallow');

    // A route that cannot start cannot be opened by widening an aisle, so the hint has
    // to name the entrance rather than the aisle.
    const narrowEntrance = presetC();
    narrowEntrance.doors = narrowEntrance.doors.map(door =>
      door.kind === 'entrance' ? { ...door, widthCells: 2 } : door);
    narrowEntrance.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [narrowIssue] = auditLayout(narrowEntrance).issues
      .filter(issue => issue.ruleCode === 'UNREACHABLE_BOOTH');
    expect(narrowIssue).toBeDefined();
    expect(issueFixHint(narrowIssue!, narrowEntrance)).toContain('Widen an entrance');

    const blockedEntrance = presetC();
    blockedEntrance.obstacles.push({ id: 'crate', label: 'Crate', x: 14, y: 17, widthCells: 1, heightCells: 3 });
    blockedEntrance.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [blockedIssue] = auditLayout(blockedEntrance).issues
      .filter(issue => issue.ruleCode === 'UNREACHABLE_BOOTH');
    expect(blockedIssue).toBeDefined();
    expect(issueFixHint(blockedIssue!, blockedEntrance)).toContain('Keep the entrance clear');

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

  it('checks the entrance once per issue list and refreshes the hints when a drag blocks it', () => {
    const clear = presetC();
    clear.booths = [
      { id: 'left', name: 'Left Desk', category: 'Info', x: 1, y: 18, widthCells: 2, heightCells: 2, rotationDeg: 0 },
      { id: 'right', name: 'Right Desk', category: 'Info', x: 22, y: 18, widthCells: 2, heightCells: 2, rotationDeg: 0 },
    ];
    clear.obstacles = [{ id: 'crate', label: 'Crate', x: 10, y: 17, widthCells: 3, heightCells: 3 }];
    const blocked = editorLayout(clear, { valid: { ...clear.obstacles[0], x: 13 }, invalid: null });
    const clearIssues = auditLayout(clear).issues;
    const blockedIssues = auditLayout(blocked).issues;
    const expectedClear = clearIssues.map(issue => issueFixHint(issue, clear));
    const expectedBlocked = blockedIssues.map(issue => issueFixHint(issue, blocked));

    const checkEntrance = vi.spyOn(audit, 'entranceRouteBlocker');
    const clearHints = issueFixHints(clearIssues, clear);
    const blockedHints = issueFixHints(blockedIssues, blocked);
    const checkedLayouts = checkEntrance.mock.calls.map(([layout]) => layout);
    checkEntrance.mockRestore();

    expect(checkedLayouts).toEqual([clear, blocked]);
    expect(clearHints).toEqual(expectedClear);
    expect(blockedHints).toEqual(expectedBlocked);
    expect(clearHints.filter(hint => hint.startsWith('Rotate '))).toHaveLength(2);
    // The blocked entrance also stops the route to the fire exit, so that finding names
    // the entrance as well.
    expect(blockedHints.filter(hint => hint.startsWith('Keep the entrance clear'))).toHaveLength(3);
  });

  it('TC-28 does not promise a route from an entrance the venue does not have', () => {
    const withEntrance = presetC();
    // A divider leaves the fire exit reachable in name only, so the exit needs a clear route.
    withEntrance.obstacles.push({ id: 'divider', label: 'Divider', x: 0, y: 7, widthCells: 30, heightCells: 1 });
    const [blocked] = auditLayout(withEntrance).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(blocked).toBeDefined();
    expect(issueFixHint(blocked!, withEntrance)).toContain('main entrance');

    const noEntrance = presetC();
    noEntrance.doors = noEntrance.doors.filter(door => door.kind === 'fire_exit');
    const [blockedExit] = auditLayout(noEntrance).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(blockedExit).toBeDefined();
    const hint = issueFixHint(blockedExit!, noEntrance);
    expect(hint).toContain('Add an entrance');
    expect(hint).not.toMatch(/main entrance/i);
  });

  it('blames the aisle, not the entrance, when a wide entrance still starts a route', () => {
    // A four-cell entrance whose clear zone holds one blocked column can still start a
    // route, so the divider that isolates the desk is the real cause of the unreachable
    // booth and the hint has to name it.
    const partial = presetC();
    partial.doors = partial.doors.map(door => door.kind === 'entrance' ? { ...door, widthCells: 4 } : door);
    partial.obstacles.push(
      { id: 'crate', label: 'Crate', x: 13, y: 17, widthCells: 1, heightCells: 3 },
      { id: 'divider', label: 'Divider', x: 0, y: 9, widthCells: 30, heightCells: 1 },
    );
    partial.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [unreachable] = auditLayout(partial).issues.filter(issue => issue.ruleCode === 'UNREACHABLE_BOOTH');
    expect(unreachable).toBeDefined();
    const hint = issueFixHint(unreachable!, partial);
    expect(hint).not.toContain('entrance');
    expect(hint).toContain("Desk's front edge");
    // Removing the crate, the action the old hint asked for, does not clear the finding,
    // so the hint must not change when the crate is gone.
    const withoutCrate = { ...partial, obstacles: partial.obstacles.filter(obstacle => obstacle.id !== 'crate') };
    const [stillUnreachable] = auditLayout(withoutCrate).issues
      .filter(issue => issue.ruleCode === 'UNREACHABLE_BOOTH');
    expect(stillUnreachable).toBeDefined();
    expect(issueFixHint(stillUnreachable!, withoutCrate)).toBe(hint);
  });

  it('names the entrance when no route can start from it', () => {
    // A path cannot exist at a 1.0 m entrance, so the exit has to name the entrance.
    const narrow = presetC();
    narrow.doors = narrow.doors.map(door => door.kind === 'entrance' ? { ...door, widthCells: 2 } : door);
    narrow.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [narrowExit] = auditLayout(narrow).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(narrowExit).toBeDefined();
    expect(issueFixHint(narrowExit!, narrow)).toContain('Widen an entrance');
    // Widening the entrance is the action that clears the finding.
    const widened = { ...narrow, doors: narrow.doors.map(door => door.kind === 'entrance' ? { ...door, widthCells: 3 } : door) };
    expect(auditLayout(widened).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED')).toHaveLength(0);

    // The same holds for an entrance whose clear zone is filled: clearing it is the fix.
    const blocked = presetC();
    blocked.obstacles.push({ id: 'crate', label: 'Crate', x: 13, y: 17, widthCells: 3, heightCells: 3 });
    blocked.booths = [
      { id: 'desk', name: 'Desk', category: 'Info', x: 4, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 },
    ];
    const [blockedExit] = auditLayout(blocked).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED');
    expect(blockedExit).toBeDefined();
    expect(issueFixHint(blockedExit!, blocked)).toContain('Keep the entrance clear');
    const cleared = { ...blocked, obstacles: blocked.obstacles.filter(obstacle => obstacle.id !== 'crate') };
    expect(auditLayout(cleared).issues.filter(issue => issue.ruleCode === 'EXIT_BLOCKED')).toHaveLength(0);
  });
});

describe('floor plan zoom stepping and clamping', () => {
  it('steps through discrete zoom levels and clamps at min and max bounds', () => {
    expect(defaultZoomLevel).toBe(zoomLevels[0]);
    expect(stepZoom(100, 'in')).toBe(150);
    expect(stepZoom(150, 'in')).toBe(200);
    expect(stepZoom(200, 'in')).toBe(300);
    expect(stepZoom(300, 'in')).toBe(300);

    expect(stepZoom(300, 'out')).toBe(200);
    expect(stepZoom(200, 'out')).toBe(150);
    expect(stepZoom(150, 'out')).toBe(100);
    expect(stepZoom(100, 'out')).toBe(100);
  });

  it('handles off-grid, out-of-range, and non-finite zoom values safely', () => {
    expect(stepZoom(120, 'in')).toBe(150);
    expect(stepZoom(120, 'out')).toBe(100);
    expect(stepZoom(50, 'in')).toBe(100);
    expect(stepZoom(400, 'out')).toBe(300);
    expect(stepZoom(Number.NaN, 'in')).toBe(150);
    expect(stepZoom(Number.NaN, 'out')).toBe(100);

    expect(clampZoom(50)).toBe(100);
    expect(clampZoom(124)).toBe(100);
    expect(clampZoom(126)).toBe(150);
    expect(clampZoom(180)).toBe(200);
    expect(clampZoom(260)).toBe(300);
    expect(clampZoom(500)).toBe(300);
    expect(clampZoom(Number.NaN)).toBe(100);
    expect(clampZoom(Number.POSITIVE_INFINITY)).toBe(100);
  });

  it('reports zoom button enabled/disabled boundaries accurately', () => {
    expect(canZoomOut(100)).toBe(false);
    expect(canZoomIn(100)).toBe(true);
    expect(canZoomOut(150)).toBe(true);
    expect(canZoomIn(150)).toBe(true);
    expect(canZoomOut(300)).toBe(true);
    expect(canZoomIn(300)).toBe(false);
    expect(canZoomOut(Number.NaN)).toBe(false);
    expect(canZoomIn(Number.NaN)).toBe(true);
  });
});

describe('door and outlet map marker selection helpers', () => {
  it('builds descriptive aria labels for entrances, fire exits, and outlet load/warning states', () => {
    expect(doorAriaLabel({ label: 'Main Entrance', kind: 'entrance' })).toBe('Main Entrance, Entrance');
    expect(doorAriaLabel({ label: 'North Fire Exit', kind: 'fire_exit' })).toBe('North Fire Exit, Fire exit');
    expect(doorAriaLabel({ label: 'North Fire Exit', kind: 'fire_exit' }, 'error'))
      .toBe('North Fire Exit, Fire exit (Modeled clearance issue)');
    expect(doorAriaLabel({ label: 'Side Door', kind: 'fire_exit' }, 'warning')).toBe('Side Door, Fire exit (Safety warning)');

    expect(outletAriaLabel({ label: 'Outlet A' }, { loadBand: 'green' })).toBe('Outlet A, Wall outlet (OK)');
    expect(outletAriaLabel({ label: 'Outlet C' }, { loadBand: 'amber' })).toBe('Outlet C, Wall outlet (High load)');
    expect(outletAriaLabel({ label: 'Outlet B' }, { loadBand: 'red', issueSeverity: 'error' }))
      .toBe('Outlet B, Wall outlet (Overloaded)');
    expect(outletAriaLabel({ label: 'Outlet E' }, { loadBand: 'green', issueSeverity: 'warning', hasCordWarning: true }))
      .toBe('Outlet E, Wall outlet (Cord warning)');
    expect(outletAriaLabel({ label: 'Outlet B' }, { loadBand: 'red', issueSeverity: 'error', hasCordWarning: true }))
      .toBe('Outlet B, Wall outlet (Overloaded, Cord warning)');
    expect(outletAriaLabel({ label: 'Outlet C' }, { loadBand: 'amber', hasCordWarning: true }))
      .toBe('Outlet C, Wall outlet (High load, Cord warning)');
  });

  it('reflects live audit status on Preset A doors and outlets', () => {
    const layout = presetA();
    const audit = auditLayout(layout);
    const outletB = layout.outlets.find(o => o.id === 'outlet-b')!;
    const outletBLoad = audit.outletLoads.find(l => l.outletId === 'outlet-b')!;
    expect(outletAriaLabel(outletB, { loadBand: outletBLoad.band, issueSeverity: 'error' }))
      .toContain('Overloaded');

    const blockedLayout = presetC();
    blockedLayout.obstacles.push({ id: 'crate', label: 'Crate', x: 13, y: 1, widthCells: 1, heightCells: 1 });
    const blockedAudit = auditLayout(blockedLayout);
    const northExit = blockedLayout.doors.find(d => d.id === 'north-exit')!;
    const exitIssue = blockedAudit.issues.find(i => i.targetIds.includes(northExit.id));
    expect(doorAriaLabel(northExit, exitIssue?.severity)).toBe('North Fire Exit, Fire exit (Modeled clearance issue)');
  });

  it('accepts primary left-click/touch pointers and Enter/Space keys for marker selection', () => {
    expect(isPrimarySelectionPointer({ isPrimary: true, pointerType: 'mouse', button: 0 })).toBe(true);
    expect(isPrimarySelectionPointer({ isPrimary: true, pointerType: 'touch', button: 0 })).toBe(true);
    expect(isPrimarySelectionPointer({ isPrimary: true, pointerType: 'pen', button: 0 })).toBe(true);
    expect(isPrimarySelectionPointer({ isPrimary: true, pointerType: 'mouse', button: 2 })).toBe(false);
    expect(isPrimarySelectionPointer({ isPrimary: true, pointerType: 'mouse', button: 1 })).toBe(false);
    expect(isPrimarySelectionPointer({ isPrimary: false, pointerType: 'touch', button: 0 })).toBe(false);

    expect(isSelectionActivationKey('Enter')).toBe(true);
    expect(isSelectionActivationKey(' ')).toBe(true);
    expect(isSelectionActivationKey('Escape')).toBe(false);
    expect(isSelectionActivationKey('ArrowRight')).toBe(false);
    expect(isSelectionActivationKey('Tab')).toBe(false);
  });
});

describe('spoken feedback for editor actions', () => {
  const booth = { id: 'booth-1', name: 'Robotics Club', category: 'Tech/Demo', x: 2, y: 4, widthCells: 4, heightCells: 4, rotationDeg: 0 } as const;
  const obstacle = { id: 'obstacle-1', label: 'Bleacher Stack', x: 0, y: 10, widthCells: 6, heightCells: 2 } as const;

  it('says where a booth moved to and how it faces', () => {
    const moved = { ...booth, x: 3 };
    expect(moveAnnouncement(moved, 1, 0, 'moved'))
      .toBe('Robotics Club moved east. Now at 1.5, 2.0 meters, facing South.');
    expect(moveAnnouncement(booth, -1, 0, 'moved')).toContain('moved west');
    expect(moveAnnouncement(booth, 0, -1, 'moved')).toContain('moved north');
    expect(moveAnnouncement(booth, 0, 1, 'moved')).toContain('moved south');
  });

  it('says why a refused move did nothing', () => {
    expect(moveAnnouncement(booth, 0, -1, 'edge'))
      .toBe('Robotics Club is at the room edge and cannot move north.');
    expect(moveAnnouncement(booth, 1, 0, 'blocked'))
      .toBe('Robotics Club cannot move east. Something is in the way.');
  });

  it('reports a rotation, and a rotation the editor refuses', () => {
    expect(rotateAnnouncement({ ...booth, rotationDeg: 90 }, 'rotated'))
      .toBe('Robotics Club rotated. Now facing East.');
    expect(rotateAnnouncement(booth, 'blocked'))
      .toBe('Robotics Club cannot rotate here. Move it into open space first.');
  });

  it('reports an add, a delete and a rename', () => {
    expect(addAnnouncement(booth)).toBe('Robotics Club added at 1.0, 2.0 meters, facing South.');
    expect(addAnnouncement(obstacle)).toBe('Bleacher Stack added at 0.0, 5.0 meters.');
    expect(deleteAnnouncement(booth, 7)).toBe('Robotics Club deleted. 7 items left on the plan.');
    expect(renameAnnouncement('Robotics Club')).toBe('Renamed to Robotics Club.');
  });

  it('names the active item and the keys that act on it', () => {
    expect(selectionAnnouncement(booth))
      .toBe('Robotics Club selected. Arrow keys move it 0.5 meters, R rotates it, Delete removes it.');
    expect(selectionAnnouncement(obstacle))
      .toBe('Bleacher Stack selected. Arrow keys move it 0.5 meters, Delete removes it.');
  });

  it('announces the edited door and its width in meters', () => {
    const layout = presetC();
    const exit = { ...layout.doors[1], widthCells: 2 };
    expect(doorWidthAnnouncement(exit, layout.room.cellSizeMeters)).toBe('North Fire Exit is now 1.0 m wide.');
  });

  it('reports history, preset loads and outlet reassignments', () => {
    expect(historyAnnouncement('undo')).toBe('Undid the last change.');
    expect(historyAnnouncement('redo')).toBe('Redid the last change.');
    expect(presetAnnouncement('Community Market Hall', '1 modeled issue'))
      .toBe('Community Market Hall loaded. 1 modeled issue.');
    expect(outletReassignAnnouncement('Kettle', 'Outlet C')).toBe('Kettle now plugs into Outlet C.');
  });

  it('describes where an item sits and what it is called', () => {
    expect(solidName(booth)).toBe('Robotics Club');
    expect(solidName(obstacle)).toBe('Bleacher Stack');
    expect(solidPlacement(booth)).toBe('1.0, 2.0 meters, facing South');
    expect(solidPlacement(obstacle)).toBe('0.0, 5.0 meters');
  });

  it('resolves the plan marker a focus request should target', () => {
    const layout = presetA();
    expect(markerKeyFor(layout, 'robotics')).toBe('booth:robotics');
    expect(markerKeyFor(layout, 'bleachers')).toBe('obstacle:bleachers');
    expect(markerKeyFor(layout, 'north-exit')).toBe('door:north-exit');
    expect(markerKeyFor(layout, 'outlet-b')).toBe('outlet:outlet-b');
    expect(markerKeyFor(layout, 'missing')).toBeNull();
  });
});

describe('editor notices', () => {
  it('marks a refused action with the kind that raised it', () => {
    const notice = warningNotice('room-size', 'Cannot shrink below 20.0 m x 14.0 m.');
    expect(notice.warning).toBe(true);
    expect(notice.warningKind).toBe('room-size');
    expect(notice.message).toBe('Cannot shrink below 20.0 m x 14.0 m.');
  });

  it('clears a refused width change only after a matching edit', () => {
    const warning = warningNotice('door-width', 'North Fire Exit would overlap another door or outlet.');
    expect(warning.warning).toBe(true);
    expect(clearResolvedWarning(warning, 'fixture-move')).toBe(warning);
    expect(clearResolvedWarning(warning, 'door-width')).toBeNull();
  });

  it('clears a warning once the action that raised it succeeds', () => {
    // A refused room resize used to stay on screen after a later, successful resize, so
    // the editor showed "Cannot shrink below 20.0 m x 14.0 m" next to a 24 m wide room.
    const warning = warningNotice('room-size', 'Cannot shrink below 20.0 m x 14.0 m.');
    expect(clearResolvedWarning(warning, 'room-size')).toBeNull();
  });

  it('clears a rotation refusal once the booth rotates', () => {
    const warning = warningNotice('rotate-blocked', 'Move the booth into open space before rotating it.');
    expect(clearResolvedWarning(warning, 'rotate-blocked')).toBeNull();
  });

  it('clears a no-space refusal once an item is added', () => {
    const warning = warningNotice('no-space', 'There is no open space for another booth.');
    expect(clearResolvedWarning(warning, 'no-space')).toBeNull();
  });

  it('keeps a warning raised by a different action', () => {
    const warning = warningNotice('no-space', 'There is no open space for another booth.');
    expect(clearResolvedWarning(warning, 'room-size')).toBe(warning);
  });

  it('keeps a plain notice, because a notice is not a warning', () => {
    const notice = { message: 'Share link copied.' };
    expect(clearResolvedWarning(notice, 'room-size')).toBe(notice);
  });

  it('keeps a warning that no action can resolve', () => {
    const warning = { message: 'This layout is too large for a share link.', warning: true };
    expect(clearResolvedWarning(warning, 'room-size')).toBe(warning);
  });

  it('handles a missing notice', () => {
    expect(clearResolvedWarning(null, 'room-size')).toBeNull();
  });
});
