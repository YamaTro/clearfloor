import type { KeyboardEvent } from 'react';
import { canPlace, doorClearZone, entranceRouteBlocker, exitOpeningFitsFootprint, exitZoneFitsFootprint, outletPoint } from './audit';
import type { AuditIssue, Booth, Door, Layout, LoadBand, Obstacle, Outlet } from './types';

export const zoomLevels = [100, 150, 200, 300] as const;
export type ZoomLevel = (typeof zoomLevels)[number];
export const defaultZoomLevel: ZoomLevel = 100;

export function clampZoom(level: number): ZoomLevel {
  if (!Number.isFinite(level)) return defaultZoomLevel;
  if (level <= zoomLevels[0]) return zoomLevels[0];
  const max = zoomLevels[zoomLevels.length - 1];
  if (level >= max) return max;
  let nearest: ZoomLevel = zoomLevels[0];
  let bestDistance = Math.abs(level - nearest);
  for (const candidate of zoomLevels) {
    const distance = Math.abs(level - candidate);
    if (distance < bestDistance) {
      nearest = candidate;
      bestDistance = distance;
    }
  }
  return nearest;
}

export function stepZoom(current: number, direction: 'in' | 'out'): ZoomLevel {
  const base = Number.isFinite(current) ? current : defaultZoomLevel;
  if (direction === 'in') {
    for (const candidate of zoomLevels) {
      if (candidate > base) return candidate;
    }
    return zoomLevels[zoomLevels.length - 1];
  }
  for (let i = zoomLevels.length - 1; i >= 0; i--) {
    if (zoomLevels[i] < base) return zoomLevels[i];
  }
  return zoomLevels[0];
}

export function canZoomIn(level: number): boolean {
  const base = Number.isFinite(level) ? level : defaultZoomLevel;
  return base < zoomLevels[zoomLevels.length - 1];
}

export function canZoomOut(level: number): boolean {
  const base = Number.isFinite(level) ? level : defaultZoomLevel;
  return base > zoomLevels[0];
}

export function isPrimarySelectionPointer(event: {
  isPrimary: boolean;
  pointerType: string;
  button: number;
}): boolean {
  return event.isPrimary && (event.pointerType !== 'mouse' || event.button === 0);
}

/**
 * Whether a touch that landed on this element belongs to a draggable plan item.
 *
 * Chromium ignores touch-action on SVG child elements, so a swipe that starts on a
 * booth is turned into a page pan and the pointer stream is cancelled before the
 * drag can finish. The editor therefore cancels the touchstart itself for the
 * draggable items, and swipes on empty floor still scroll the page or pan a
 * zoomed plan.
 */
export function isDraggableSolidTarget(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const element = target as { closest?: (selector: string) => unknown };
  if (typeof element.closest !== 'function') return false;
  return Boolean(element.closest('.solid'));
}

/**
 * Keep a touch that starts on a draggable plan item from turning into a page pan.
 *
 * Chromium ignores touch-action on SVG child elements, so without this the browser
 * starts scrolling as soon as the finger moves and cancels the pointer stream, and
 * the booth never moves. Swipes on empty floor are left alone, so the page still
 * scrolls and a zoomed plan still pans.
 */
export function holdDragGesture(event: { target: EventTarget | null; preventDefault: () => void }): void {
  if (isDraggableSolidTarget(event.target)) event.preventDefault();
}

export function isSelectionActivationKey(key: string): boolean {
  return key === 'Enter' || key === ' ';
}

/**
 * Resolve the button that currently holds focus inside a dialog.
 * Handles a focused child element (text or icon) inside the button.
 */
function focusedButton(target: EventTarget | null, buttons: HTMLButtonElement[]): HTMLButtonElement | null {
  const candidate = target as { closest?: (selector: string) => unknown } | null;
  const owner = typeof candidate?.closest === 'function' ? candidate.closest('button') : null;
  const button = (owner as HTMLButtonElement | null) ?? (target as HTMLButtonElement | null);
  return button && buttons.includes(button) ? button : null;
}

/**
 * Keep Tab and Shift+Tab inside an open dialog by wrapping focus at its edges.
 */
export function wrapDialogTab(event: Pick<KeyboardEvent<HTMLElement>, 'key' | 'shiftKey' | 'target' | 'preventDefault'> & {
  currentTarget: Pick<HTMLElement, 'querySelectorAll'>;
}): void {
  if (event.key !== 'Tab') return;
  // Both dialogs contain only buttons as keyboard controls.
  const buttons = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('button:not(:disabled)'));
  const first = buttons[0];
  const last = buttons[buttons.length - 1];
  if (!first || !last) return;
  if (focusedButton(event.target, buttons) !== (event.shiftKey ? first : last)) return;
  event.preventDefault();
  (event.shiftKey ? last : first).focus();
}

export function doorAriaLabel(
  door: Pick<Door, 'label' | 'kind'>,
  severity?: AuditIssue['severity'],
): string {
  const kindLabel = door.kind === 'fire_exit' ? 'Fire exit' : 'Entrance';
  if (severity === 'error') return `${door.label}, ${kindLabel} (Modeled clearance issue)`;
  if (severity === 'warning') return `${door.label}, ${kindLabel} (Safety warning)`;
  return `${door.label}, ${kindLabel}`;
}

export function outletAriaLabel(
  outlet: Pick<Outlet, 'label'>,
  options: {
    loadBand?: LoadBand;
    issueSeverity?: AuditIssue['severity'];
    hasCordWarning?: boolean;
  } = {},
): string {
  const { loadBand, issueSeverity, hasCordWarning } = options;
  const statuses: string[] = [];
  if (loadBand === 'red' || issueSeverity === 'error') {
    statuses.push('Overloaded');
  } else if (loadBand === 'amber') {
    statuses.push('High load');
  }
  if (hasCordWarning || issueSeverity === 'warning') {
    statuses.push('Cord warning');
  }
  if (statuses.length === 0) return `${outlet.label}, Wall outlet (OK)`;
  return `${outlet.label}, Wall outlet (${statuses.join(', ')})`;
}

export type ShortcutCommand =
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'deselect' };

export interface ShortcutKeyEvent {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
}

export interface ShortcutContext {
  isEditableTarget: boolean;
  isModalOpen?: boolean;
}

export type MarkerCommand =
  | { type: 'nudge'; dx: number; dy: number }
  | { type: 'door-width'; step: -1 | 1 }
  | { type: 'rotate' }
  | { type: 'delete' }
  | { type: 'select' };

/**
 * Resolve a key pressed while a floor-plan marker holds DOM focus.
 */
export function resolveMarkerKey(event: ShortcutKeyEvent, canRotate: boolean, canResizeDoor = false): MarkerCommand | null {
  const { key, ctrlKey, metaKey, altKey, shiftKey } = event;
  if (ctrlKey || metaKey || altKey) return null;
  if (canResizeDoor && !shiftKey && (key === '[' || key === ']')) {
    return { type: 'door-width', step: key === '[' ? -1 : 1 };
  }
  const direction = arrowSteps[key];
  if (direction) return { type: 'nudge', dx: direction[0], dy: direction[1] };
  if (isSelectionActivationKey(key)) return { type: 'select' };
  if ((key === 'r' || key === 'R') && !shiftKey && canRotate) {
    return { type: 'rotate' };
  }
  if (key === 'Delete' || key === 'Backspace') return { type: 'delete' };
  return null;
}

const arrowSteps: Record<string, [number, number]> = {
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
};

/**
 * Determine whether an event target is an editable form control where
 * global keyboard shortcuts must not intercept user typing.
 */
export function isEditableElement(target: EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as { tagName?: string; isContentEditable?: boolean; closest?: (selector: string) => unknown };
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) return true;
  return false;
}

/**
 * Resolve a keyboard event into a ClearFloor editor command, or null if
 * the key should be ignored (e.g. while typing in a form field).
 */
export function resolveShortcut(
  event: ShortcutKeyEvent,
  context: ShortcutContext,
): ShortcutCommand | null {
  if (context.isEditableTarget) return null;

  if (event.key === 'Escape') {
    if (event.ctrlKey || event.metaKey || event.altKey) return null;
    return { type: 'deselect' };
  }

  if (context.isModalOpen) return null;

  const mod = event.ctrlKey || event.metaKey;
  const lower = event.key.toLowerCase();

  if (mod && !event.altKey) {
    if (lower === 'z') {
      return event.shiftKey ? { type: 'redo' } : { type: 'undo' };
    }
    if (lower === 'y' && !event.shiftKey) {
      return { type: 'redo' };
    }
  }
  return null;
}

export function loadBandLabel(band: LoadBand): string {
  switch (band) {
    case 'green': return 'OK';
    case 'amber': return 'High load';
    case 'red': return 'Overloaded';
  }
}

export function loadBandSymbol(band: LoadBand): string {
  switch (band) {
    case 'green': return '✓';
    case 'amber': return '△';
    case 'red': return '!';
  }
}

export function severityLabel(severity: AuditIssue['severity']): string {
  return severity === 'error' ? 'Error' : 'Warning';
}

export function facingLabel(rotationDeg: Booth['rotationDeg']): string {
  switch (rotationDeg) {
    case 0: return 'South';
    case 90: return 'East';
    case 180: return 'North';
    case 270: return 'West';
  }
}

/**
 * The key the floor plan registers a marker under. The editor uses it to move
 * focus to the item an audit issue names.
 */
export function markerKeyFor(layout: Layout, id: string): string | null {
  if (layout.booths.some(booth => booth.id === id)) return `booth:${id}`;
  if (layout.obstacles.some(obstacle => obstacle.id === id)) return `obstacle:${id}`;
  if (layout.doors.some(door => door.id === id)) return `door:${id}`;
  if (layout.outlets.some(outlet => outlet.id === id)) return `outlet:${id}`;
  return null;
}

/** The display name of a booth or an obstacle. */
export function solidName(solid: Booth | Obstacle): string {
  return 'name' in solid ? solid.name : solid.label;
}

/** The compass direction a keyboard nudge moves an item in. */
function directionLabel(dx: number, dy: number): string {
  if (dx > 0) return 'east';
  if (dx < 0) return 'west';
  if (dy > 0) return 'south';
  return 'north';
}

/** Where an item sits now, in meters, with the facing of a booth. */
export function solidPlacement(solid: Booth | Obstacle): string {
  const position = `${(solid.x * 0.5).toFixed(1)}, ${(solid.y * 0.5).toFixed(1)} meters`;
  return 'category' in solid ? `${position}, facing ${facingLabel(solid.rotationDeg)}` : position;
}

/**
 * Spoken feedback for a keyboard move. A move the editor refuses has to say so:
 * a refused move that says nothing is indistinguishable from a dead key.
 */
export function moveAnnouncement(
  solid: Booth | Obstacle,
  dx: number,
  dy: number,
  outcome: 'moved' | 'edge' | 'blocked',
): string {
  const name = solidName(solid);
  const direction = directionLabel(dx, dy);
  if (outcome === 'edge') return `${name} is at the room edge and cannot move ${direction}.`;
  if (outcome === 'blocked') return `${name} cannot move ${direction}. Something is in the way.`;
  return `${name} moved ${direction}. Now at ${solidPlacement(solid)}.`;
}

/** Spoken feedback for a rotation, including the one the editor refuses. */
export function rotateAnnouncement(solid: Booth | Obstacle, outcome: 'rotated' | 'blocked'): string {
  const name = solidName(solid);
  if (outcome === 'blocked') return `${name} cannot rotate here. Move it into open space first.`;
  return `${name} rotated. Now facing ${facingLabel((solid as Booth).rotationDeg)}.`;
}

export function deleteAnnouncement(solid: Booth | Obstacle, remaining: number): string {
  return `${solidName(solid)} deleted. ${remaining} items left on the plan.`;
}

export function addAnnouncement(solid: Booth | Obstacle): string {
  return `${solidName(solid)} added at ${solidPlacement(solid)}.`;
}

export function renameAnnouncement(name: string): string {
  return `Renamed to ${name}.`;
}

/** What a screen reader hears when a plan item becomes the active item. */
export function selectionAnnouncement(solid: Booth | Obstacle): string {
  const name = solidName(solid);
  return 'category' in solid
    ? `${name} selected. Arrow keys move it 0.5 meters, R rotates it, Delete removes it.`
    : `${name} selected. Arrow keys move it 0.5 meters, Delete removes it.`;
}

export function doorWidthAnnouncement(door: Door, cellSizeMeters: number): string {
  return `${door.label} is now ${(door.widthCells * cellSizeMeters).toFixed(1)} m wide.`;
}

export function historyAnnouncement(action: 'undo' | 'redo'): string {
  return action === 'undo' ? 'Undid the last change.' : 'Redid the last change.';
}

export function presetAnnouncement(title: string, summary: string): string {
  return `${title} loaded. ${summary}.`;
}

export function outletReassignAnnouncement(applianceName: string, outletLabel: string): string {
  return `${applianceName} now plugs into ${outletLabel}.`;
}

type SolidItem = (Booth & { kind: 'booth'; displayName: string }) | (Obstacle & { kind: 'obstacle'; displayName: string });

function findSolid(layout: Layout, id: string): SolidItem | null {
  const booth = layout.booths.find(item => item.id === id);
  if (booth) return { ...booth, kind: 'booth', displayName: booth.name };
  const obstacle = layout.obstacles.find(item => item.id === id);
  if (obstacle) return { ...obstacle, kind: 'obstacle', displayName: obstacle.label };
  return null;
}

function isFrontAgainstWall(layout: Layout, booth: Booth): boolean {
  switch (booth.rotationDeg) {
    case 0: return booth.y + booth.heightCells >= layout.room.heightCells;
    case 90: return booth.x + booth.widthCells >= layout.room.widthCells;
    case 180: return booth.y <= 0;
    case 270: return booth.x <= 0;
  }
}

function directionFromOther(movable: SolidItem, anchor: SolidItem) {
  if (movable.x >= anchor.x + anchor.widthCells) {
    return { direction: 'east', dx: 1, dy: 0, gapCells: movable.x - (anchor.x + anchor.widthCells) };
  }
  if (anchor.x >= movable.x + movable.widthCells) {
    return { direction: 'west', dx: -1, dy: 0, gapCells: anchor.x - (movable.x + movable.widthCells) };
  }
  if (movable.y >= anchor.y + anchor.heightCells) {
    return { direction: 'south', dx: 0, dy: 1, gapCells: movable.y - (anchor.y + anchor.heightCells) };
  }
  if (anchor.y >= movable.y + movable.heightCells) {
    return { direction: 'north', dx: 0, dy: -1, gapCells: anchor.y - (movable.y + movable.heightCells) };
  }
  return null;
}

/** All unreachable-booth hints in this list share the same entrance check. */
export function issueFixHints(issues: readonly AuditIssue[], layout: Layout): string[] {
  let blocker: ReturnType<typeof entranceRouteBlocker> | undefined;
  const getEntranceBlocker = () => {
    if (blocker === undefined) blocker = entranceRouteBlocker(layout);
    return blocker;
  };
  return issues.map(issue => issueFixHint(issue, layout, getEntranceBlocker));
}

/** Produce an actionable fix hint from the current layout geometry. */
export function issueFixHint(issue: AuditIssue, layout: Layout,
  getEntranceBlocker = () => entranceRouteBlocker(layout)): string {
  const step = layout.room.cellSizeMeters;

  switch (issue.ruleCode) {
    case 'UNREACHABLE_BOOTH': {
      const booth = layout.booths.find(item => item.id === issue.targetIds[0]);
      if (!booth) return 'Widen the walkway to at least 1.5 m (3 grid squares) from an entrance.';
      if (!layout.doors.some(door => door.kind === 'entrance')) {
        return `Add an entrance to the venue so visitors have a 1.5 m route to ${booth.name}.`;
      }
      // A route that cannot start cannot be opened by widening an aisle, so the entrance is
      // named before any suggestion about the aisle.
      const entranceBlocker = getEntranceBlocker();
      if (entranceBlocker === 'too-narrow') {
        return `Widen an entrance to at least 1.5 m so a 1.5 m route can start.`;
      }
      if (entranceBlocker === 'blocked') {
        return `Keep the entrance clear so a 1.5 m route can start to ${booth.name}.`;
      }
      if (isFrontAgainstWall(layout, booth)) {
        return `Rotate ${booth.name} so its front edge faces open floor space.`;
      }
      return `Open a continuous 1.5 m aisle to ${booth.name}'s front edge, or move blocking booths aside.`;
    }

    case 'PINCH_POINT': {
      const first = findSolid(layout, issue.targetIds[0]);
      const second = findSolid(layout, issue.targetIds[1]);
      if (first && second) {
        const movable = first.kind === 'booth' ? first : second;
        const anchor = movable.id === first.id ? second : first;
        const rel = directionFromOther(movable, anchor);
        if (rel) {
          const shiftCells = Math.max(1, 3 - rel.gapCells);
          const destination = { ...movable, x: movable.x + rel.dx * shiftCells, y: movable.y + rel.dy * shiftCells };
          if (canPlace(layout, destination, movable.id)) {
            const shiftMeters = shiftCells * step;
            return `Move ${movable.displayName} ${rel.direction} by ${shiftMeters.toFixed(1)} m to open a 1.5 m aisle.`;
          }
        }
        return `Reposition ${movable.displayName} or ${anchor.displayName} to leave a 1.5 m aisle between them.`;
      }
      return 'Separate the two items to leave at least a 1.5 m wide aisle.';
    }

    case 'EXIT_BLOCKED': {
      const door = layout.doors.find(item => item.id === issue.targetIds[0]);
      if (!door) return 'Keep a clear 1.5 m × 1.5 m zone inside every fire exit.';
      const zone = doorClearZone(layout.room, door);
      const blocker = [...layout.booths, ...layout.obstacles].find(solid =>
        solid.x < zone.x + zone.widthCells && solid.x + solid.widthCells > zone.x
        && solid.y < zone.y + zone.heightCells && solid.y + solid.heightCells > zone.y,
      );
      if (blocker) {
        const blockerName = 'name' in blocker ? blocker.name : blocker.label;
        return `Move ${blockerName} completely out of ${door.label}'s 1.5 m × 1.5 m clear zone.`;
      }
      // A clear zone narrower than the modeled footprint can never hold one. A narrow opening
      // is fixed by widening the door; a room too shallow for the 3-cell deep zone is not.
      if (!exitZoneFitsFootprint(layout.room, door)) {
        if (!exitOpeningFitsFootprint(door)) {
          return `Widen ${door.label} to at least 1.5 m so a wheelchair footprint can fit its clear zone.`;
        }
        return `The room is too shallow for a 1.5 m deep clear zone at ${door.label}.`;
      }
      // Without an entrance there is no route to open, so do not point at a door that is absent.
      if (!layout.doors.some(item => item.kind === 'entrance')) {
        return `Add an entrance to the venue so there is a 1.5 m route to ${door.label}.`;
      }
      // A route that cannot start cannot reach this exit, so the entrance is named before
      // any suggestion about the path between the entrance and the exit.
      const entranceBlocker = getEntranceBlocker();
      if (entranceBlocker === 'too-narrow') {
        return `Widen an entrance to at least 1.5 m so a 1.5 m route can start to ${door.label}.`;
      }
      if (entranceBlocker === 'blocked') {
        return `Keep the entrance clear so a 1.5 m route can start to ${door.label}.`;
      }
      return `Open a 1.5 m wide path from the main entrance to ${door.label}.`;
    }

    case 'BREAKER_OVERLOAD': {
      const outlet = layout.outlets.find(item => item.id === issue.targetIds[0]);
      if (!outlet) return 'Ask venue staff to confirm spare circuit capacity before moving a high-wattage appliance.';
      const onOutlet = layout.appliances
        .filter(item => item.outletId === outlet.id)
        .sort((a, b) => b.watts - a.watts);
      const top = onOutlet[0];
      const topBooth = top ? layout.booths.find(b => b.id === top.boothId) : null;
      const wattsByOutlet = new Map<string, number>();
      for (const app of layout.appliances) {
        wattsByOutlet.set(app.outletId, (wattsByOutlet.get(app.outletId) ?? 0) + app.watts);
      }
      const spare = top && topBooth
        ? layout.outlets
            .filter(candidate => {
              if (candidate.id === outlet.id) return false;
              const limit = layout.room.voltage * (candidate.breakerAmps ?? layout.room.defaultBreakerAmps);
              return (wattsByOutlet.get(candidate.id) ?? 0) + top.watts <= limit;
            })
            .sort((a, b) => {
              const bx = topBooth.x + topBooth.widthCells / 2;
              const by = topBooth.y + topBooth.heightCells / 2;
              const pa = outletPoint(layout.room, a);
              const pb = outletPoint(layout.room, b);
              return Math.hypot(pa.x - bx, pa.y - by) - Math.hypot(pb.x - bx, pb.y - by);
            })[0]
        : undefined;
      if (top && topBooth && spare) {
        return `Confirm spare circuit capacity with venue staff, then select ${topBooth.name} and reassign ${top.applianceName} (${top.watts} W) from ${outlet.label} to ${spare.label}.`;
      }
      if (top && topBooth) {
        return `Ask venue staff which circuit can handle ${topBooth.name}'s ${top.applianceName} (${top.watts} W). Correct the modeled breaker rating only to match venue-verified capacity.`;
      }
      return `Reduce the load on ${outlet.label}. Confirm spare circuit capacity with venue staff before reassigning appliances.`;
    }

    case 'CORD_CROSSING': {
      const booth = layout.booths.find(item => item.id === issue.targetIds[0]);
      const outlet = layout.outlets.find(item => item.id === issue.targetIds[1]);
      if (booth && outlet) {
        return `Reassign ${booth.name} to an outlet on the same wall, or place ${booth.name} next to ${outlet.label} so the cord avoids walkways.`;
      }
      return 'Plug this booth into an outlet on the same side of the room so the cord does not cross a walkway.';
    }

    case 'ACOUSTIC_CONFLICT': {
      const stage = layout.booths.find(item => item.id === issue.targetIds[0]);
      const quiet = layout.booths.find(item => item.id === issue.targetIds[1]);
      if (stage && quiet) {
        return `Move ${quiet.name} or ${stage.name} further apart so they have at least 4.0 m between edges.`;
      }
      return 'Place loud and quiet booths at least 4.0 m apart.';
    }
  }
}

/**
 * A warning the editor raises about an action it refused. The kind lets the editor clear
 * the warning once that same action succeeds, so a notice never contradicts the plan.
 */
export type WarningKind = 'room-size' | 'rotate-blocked' | 'no-space' | 'fixture-move' | 'door-width';

export interface Notice {
  message: string;
  link?: string;
  warning?: boolean;
  warningKind?: WarningKind;
}

/**
 * The notice to show after an editor action was refused.
 */
export function warningNotice(kind: WarningKind, message: string): Notice {
  return { message, warning: true, warningKind: kind };
}

/**
 * The notice to keep once an action of this kind has succeeded.
 *
 * A warning the editor raised for an earlier attempt is cleared when that same action
 * succeeds later: the plan has changed, so the old error no longer describes it. A
 * warning raised by a different action, and any plain notice, is kept.
 */
export function clearResolvedWarning(notice: Notice | null, kind: WarningKind): Notice | null {
  if (!notice || !notice.warning) return notice;
  return notice.warningKind === kind ? null : notice;
}
