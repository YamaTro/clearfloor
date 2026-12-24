import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useReducer, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent } from 'react';
import { CategorySwatch, FloorPlan, solidName } from './FloorPlan';
import type { Solid } from './FloorPlan';
import { auditLayout, canPlace, formatLoadPercent } from './lib/audit';
import { presetA, presets } from './lib/presets';
import { clampPosition, createHistory, decodeLayoutFromHash, deleteBooth, deleteObstacle, editorLayout, encodeLayoutToHash,
  exportLayoutToJson, historyReducer, importLayoutFile, isValidBreakerAmps, maxBreakerAmps,
  maxHashPayloadLength, maxRoomHeightCells, maxRoomWidthCells, minBreakerAmps, minRoomHeightCells,
  minRoomWidthCells, nudgeFixture, nudgeSolid,
  reassignApplianceOutlet, resizeDoor, resizeRoom, rotateBoothInLayout, updateSolid } from './lib/state';
import { issueSummary, modelAssumptions, modelLimits, packetFixtureRows, venueChecklist } from './lib/packet';
import { categories, voltages } from './lib/types';
import type { AuditIssue, AuditResult, Booth, Cell, Layout, Obstacle, OutletLoad, Rect, Voltage, Wall } from './lib/types';
import { addAnnouncement, canZoomIn, canZoomOut, clearResolvedWarning, defaultZoomLevel, deleteAnnouncement, doorWidthAnnouncement, facingLabel,
  historyAnnouncement, holdDragGesture, isEditableElement, isPrimarySelectionPointer, issueFixHints, loadBandLabel, loadBandSymbol,
  moveAnnouncement, markerKeyFor, outletReassignAnnouncement, presetAnnouncement, renameAnnouncement, resolveShortcut,
  rotateAnnouncement, selectionAnnouncement, severityLabel, stepZoom, warningNotice, wrapDialogTab } from './lib/ux';
import type { WarningKind, ZoomLevel } from './lib/ux';

/**
 * The notices the editor raises when it refuses an action. Each one carries the kind of
 * the refused action, so the editor can clear it once that same action succeeds and the
 * notice stops contradicting the plan.
 */
export function roomResizeNotice(error: string): Banner {
  return warningNotice('room-size', error);
}

export function rotateBlockedNotice(): Banner {
  return warningNotice('rotate-blocked', 'Move the booth into open space before rotating it.');
}

export function noSpaceNotice(kind: 'booth' | 'obstacle'): Banner {
  return warningNotice('no-space', 'There is no open space for another ' + kind + '.');
}

const introStorageKey = 'clearfloor.introDismissed';

interface Banner {
  message: string;
  link?: string;
  warning?: boolean;
  /** Which refused action raised the warning, so a later success of that action clears it. */
  warningKind?: WarningKind;
}

interface Drag {
  pointerId: number;
  solid: Solid;
  start: Cell;
  lastValid: Solid;
}

function initialLayout(): { layout: Layout; banner: Banner | null } {
  const hash = window.location.hash;
  if (hash.startsWith('#l=')) {
    const shared = decodeLayoutFromHash(hash);
    if (shared) return { layout: shared, banner: null };
    return {
      layout: presetA(),
      banner: { message: 'This share link could not be read. The Gym Fair is open instead.', warning: true },
    };
  }
  return { layout: presetA(), banner: null };
}

function initialShowIntro(): boolean {
  try {
    return window.localStorage.getItem(introStorageKey) !== '1';
  } catch {
    return true;
  }
}

function persistIntroDismissed(dismissed: boolean) {
  try {
    if (dismissed) window.localStorage.setItem(introStorageKey, '1');
    else window.localStorage.removeItem(introStorageKey);
  } catch {
    // Ignore storage errors in restricted environments.
  }
}

function firstFreeSpot(layout: Layout, size: number): Rect | null {
  const { widthCells, heightCells } = layout.room;
  for (let y = 0; y <= heightCells - size; y++) {
    for (let x = 0; x <= widthCells - size; x++) {
      const rect = { x, y, widthCells: size, heightCells: size };
      if (canPlace(layout, rect)) return rect;
    }
  }
  return null;
}

function newSolidId(layout: Layout, kind: string): string {
  const ids = new Set([
    ...layout.booths, ...layout.obstacles, ...layout.doors, ...layout.outlets, ...layout.appliances,
  ].map(item => item.id));
  let number = 1;
  while (ids.has(`${kind}-${number}`)) number++;
  return `${kind}-${number}`;
}

function formatLoad(load: OutletLoad): string {
  return `${load.loadWatts} W / ${load.limitWatts} W (${formatLoadPercent(load.percent)})`;
}

function FixtureMoveControls({ wall, onMove }: { wall: Wall; onMove: (step: -1 | 1) => void }) {
  const horizontal = wall === 'N' || wall === 'S';
  return (
    <div className="inspector-actions" role="group" aria-label="Move fixture 0.5 m along the wall">
      <button type="button" onClick={() => onMove(-1)}>{horizontal ? 'Move west' : 'Move north'}</button>
      <button type="button" onClick={() => onMove(1)}>{horizontal ? 'Move east' : 'Move south'}</button>
    </div>
  );
}

function MapLegend({ showReach, hasErrors, hasWarnings, compact = false }: {
  showReach: boolean;
  hasErrors: boolean;
  hasWarnings: boolean;
  compact?: boolean;
}) {
  return (
    <ul className={`map-legend${compact ? ' compact-legend' : ''}`} aria-label="Floor plan legend">
      {categories.map(category => (
        <li key={category}><CategorySwatch category={category} />{category}</li>
      ))}
      <li><CategorySwatch category="Obstacle" />Obstacle</li>
      <li><span className="swatch entrance" />Entrance</li>
      <li><span className="swatch fire_exit" />Fire exit</li>
      <li><span className="swatch outlet-swatch" />Outlet</li>
      {showReach && <li><span className="swatch reach-swatch" />Wheelchair reach</li>}
      {(hasErrors || !compact) && <li><span className="swatch error-swatch" />Blocked / Unreachable</li>}
      {(hasWarnings || !compact) && <li><span className="swatch warning-swatch" />Pinch / Cord warning</li>}
    </ul>
  );
}

function IssueList({ layout, issues, onSelect }: {
  layout: Layout;
  issues: AuditIssue[];
  onSelect?: (issue: AuditIssue) => void;
}) {
  if (!issues.length) {
    return (
      <p className="clear-result">
        No issues found in modeled checks.
      </p>
    );
  }
  const hints = issueFixHints(issues, layout);
  return (
    <ul className="issue-list">
      {issues.map((issue, index) => {
        const details = (
          <>
            <span className="issue-title">
              <span className={`issue-icon ${issue.severity}`} aria-hidden="true">
                {issue.severity === 'error' ? '!' : '△'}
              </span>
              <span className="issue-heading-text">{issue.title}</span>
              <span className={`severity-tag ${issue.severity}`}>{severityLabel(issue.severity)}</span>
              {onSelect && <span className="issue-action-cue">Select in plan</span>}
            </span>
            <span className="issue-message">{issue.message}</span>
            <span className="issue-fix"><strong>Fix:</strong> {hints[index]}</span>
          </>
        );
        return (
          <li key={issue.id}>
            {onSelect
              ? <button type="button" className="issue-entry" title="Select this item on the plan"
                onClick={() => onSelect(issue)}>{details}</button>
              : <div className="issue-entry static-entry">{details}</div>}
          </li>
        );
      })}
    </ul>
  );
}

function Scoreboard({ layout, audit, summary, onIssue, onOpenAuditGuide }: {
  layout: Layout;
  audit: AuditResult;
  summary: string;
  onIssue: (issue: AuditIssue) => void;
  onOpenAuditGuide: (opener: HTMLButtonElement) => void;
}) {
  return (
    <section className="panel scoreboard" aria-labelledby="scoreboard-heading">
      <div className="scoreboard-header">
        <h2 id="scoreboard-heading">Safety Scoreboard</h2>
        <div className="scoreboard-header-actions">
          <span className="issue-count-pill">{summary}</span>
          <button type="button" className="text-link-button" aria-haspopup="dialog"
            onClick={event => onOpenAuditGuide(event.currentTarget)}>
            How audits work
          </button>
        </div>
      </div>
      {audit.issues.length > 0 && (
        <p className="muted scoreboard-hint">
          Select an issue to focus that item on the plan and open the item it names in the Inspector.
        </p>
      )}
      <IssueList layout={layout} issues={audit.issues} onSelect={onIssue} />
      <h3>Outlet Loads ({layout.room.voltage} V)</h3>
      {audit.outletLoads.length === 0 && <p className="muted">No wall outlets in this venue.</p>}
      <ul className="circuits">
        {audit.outletLoads.map((load, index) => {
          const outlet = layout.outlets[index];
          const status = loadBandLabel(load.band);
          const symbol = loadBandSymbol(load.band);
          const fillPercent = Math.min(100, load.percent);
          return (
            <li key={load.outletId}>
              <div className="circuit-label">
                <span className="circuit-name-group">
                  <strong>{outlet.label}</strong>
                  <span className={`load-badge ${load.band}`}>
                    <span aria-hidden="true">{symbol}</span> {status}
                  </span>
                </span>
                <span className="circuit-watts">{formatLoad(load)}</span>
              </div>
              <div className="load-track" role="meter"
                aria-label={`${outlet.label} load`}
                aria-valuemin={0} aria-valuemax={100}
                aria-valuenow={Math.round(fillPercent)}
                aria-valuetext={`${formatLoad(load)} — ${status}`}>
                <div className={`load-fill ${load.band}`} style={{ width: `${fillPercent}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function AuditGuideModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) closeButtonRef.current?.focus();
  }, [open]);

  if (!open) return null;

  return (
    <div className="modal-backdrop" role="presentation"
      onClick={event => { if (event.target === event.currentTarget) onClose(); }}>
      <div className="modal-card" role="dialog" aria-modal="true" aria-labelledby="audit-guide-title" onKeyDown={wrapDialogTab}>
        <div className="modal-header">
          <div>
            <p className="modal-kicker">Transparent Safety Engine</p>
            <h2 id="audit-guide-title">How the audits work</h2>
          </div>
          <button ref={closeButtonRef} type="button" onClick={onClose}>Close</button>
        </div>
        <p className="modal-intro">
          ClearFloor runs six modeled checks locally in your browser as the layout changes.
        </p>
        <div className="audit-guide-grid">
          <article className="audit-guide-item">
            <h3>0.5 m Grid Model</h3>
            <p>
              The floor uses <strong>0.5 m × 0.5 m</strong> cells, and booths, obstacles, doors, and outlets use whole-cell coordinates.
            </p>
          </article>
          <article className="audit-guide-item">
            <h3>Wheelchair Clearance BFS (3 × 3 Cells / 1.5 m)</h3>
            <p>
              A wheelchair turning and travel footprint is modeled as a clear <strong>3 × 3 cell (1.5 × 1.5 m)</strong> square with zero solids inside. Breadth-First Search (BFS) starts from every clear 3 × 3 footprint fully inside an entrance zone and steps one cell at a time north, south, east, or west. The green overlay marks the union of all visited footprints. Each booth passes when at least 2 cells immediately outside its front edge (or 1 cell for a 1-cell-wide front) are reached.
            </p>
          </article>
          <article className="audit-guide-item">
            <h3>Pinch Points (Narrow Aisles)</h3>
            <p>
              If two non-touching booths or obstacles overlap along one axis with a <strong>1-cell (0.5 m) or 2-cell (1.0 m)</strong> open gap between them—and the aisle stays open on both sides of that gap—ClearFloor raises one pinch-point warning for the pair. Flush neighbors (0 m gap) and gaps that are closed on one side are ignored.
            </p>
          </article>
          <article className="audit-guide-item">
            <h3>Fire-Exit Clear Zones</h3>
            <p>
              Every fire exit reserves a <strong>1.5 m deep (3-cell)</strong> clear zone directly inside the doorway across its width. If any booth or obstacle enters that zone, or if no BFS-reachable 3 × 3 wheelchair footprint can fit inside it, ClearFloor raises an error.
            </p>
          </article>
          <article className="audit-guide-item">
            <h3>Breaker Load Bands</h3>
            <p>
              For each wall outlet, ClearFloor compares its assigned appliance watts with the modeled capacity of <strong>voltage × breaker amps</strong> (default 100 V × 15 A = 1,500 W). Confirm actual capacity and shared circuits with venue staff.
            </p>
            <ul className="band-list">
              <li><span className="load-badge green">✓ OK</span> <strong>&le; 80%</strong> of modeled capacity</li>
              <li><span className="load-badge amber">△ High load</span> <strong>&gt; 80% to 100%</strong> of modeled capacity</li>
              <li><span className="load-badge red">! Overloaded</span> <strong>&gt; 100%</strong> of modeled capacity</li>
            </ul>
          </article>
          <article className="audit-guide-item">
            <h3>Cord Walkway Crossings</h3>
            <p>
              ClearFloor flags a modeled cord crossing when the straight line from an appliance’s booth center to its assigned outlet crosses the interior of a cell shaded by the wheelchair overlay. Moving a nearby booth can open a route and flag a cord whose endpoints stay fixed.
            </p>
          </article>
          <article className="audit-guide-item">
            <h3>Loud / Quiet 4.0 m Separation</h3>
            <p>
              Between every <strong>Stage/Loud</strong> booth and every <strong>Quiet/Sensory</strong> booth, ClearFloor measures the shortest edge-to-edge Euclidean distance in meters. Pairs closer than <strong>4.0 m</strong> (8 cells) trigger an acoustic warning; 4.0 m and above pass.
            </p>
          </article>
        </div>
        <p className="modal-footnote muted">
          The engine benchmark times 100 audit runs after warm-up on the 40 × 28-cell Gym Fair preset. It checks for median and 95th-percentile audit times below 10 ms. Browser drag and rendering times are outside the benchmark’s scope.
        </p>
        <p className="modal-footnote muted">
          Model assumptions: booths and obstacles are axis-aligned rectangles, cords follow straight paths, and acoustic distance assumes an open hall without wall attenuation.
        </p>
      </div>
    </div>
  );
}

/**
 * The packet is memoized and rendered from the committed layout, so a live drag preview
 * never re-renders this hidden second copy of the floor plan.
 */
const PrintPacket = memo(function PrintPacket({ layout, audit, summary, showReach, isPreview, onClose }: {
  layout: Layout;
  audit: AuditResult;
  summary: string;
  showReach: boolean;
  isPreview: boolean;
  onClose: () => void;
}) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (isPreview) closeButtonRef.current?.focus();
  }, [isPreview]);

  const roomWidthM = (layout.room.widthCells * layout.room.cellSizeMeters).toFixed(1);
  const roomHeightM = (layout.room.heightCells * layout.room.cellSizeMeters).toFixed(1);
  const hasErrors = audit.issues.some(issue => issue.severity === 'error');
  const hasWarnings = audit.issues.some(issue => issue.severity === 'warning');
  const outletById = new Map(layout.outlets.map(outlet => [outlet.id, outlet]));
  const boothById = new Map(layout.booths.map(booth => [booth.id, booth]));
  const fixtureRows = packetFixtureRows(layout, audit);
  const generatedOn = new Date().toISOString().slice(0, 10);

  return (
    <div className={`print-shell${isPreview ? ' is-preview' : ''}`}
      role={isPreview ? 'dialog' : undefined}
      aria-modal={isPreview ? true : undefined}
      aria-labelledby={isPreview ? 'print-preview-title' : undefined}
      onKeyDown={isPreview ? wrapDialogTab : undefined}>
      {isPreview && (
        <div className="print-preview-bar">
          <div className="print-preview-bar-inner">
            <div>
              <strong id="print-preview-title">A4 Setup Packet Preview</strong>
              <span className="muted"> Scaled floor plan, audit summary, booth directory, and outlet loads.</span>
            </div>
            <div className="tool-group">
              <button ref={closeButtonRef} type="button" onClick={onClose}>Close Preview</button>
              <button type="button" className="primary-button" onClick={() => window.print()}>Print / Save PDF</button>
            </div>
          </div>
        </div>
      )}
      <section className="print-packet" aria-label="Printable A4 setup packet">
        <header className="print-header">
          <div>
            <p className="print-kicker">ClearFloor — Event Setup Packet</p>
            <h1>{layout.title}</h1>
            <p className="print-meta">
              Room {roomWidthM} × {roomHeightM} m (0.5 m grid) • {layout.room.voltage} V / {layout.room.defaultBreakerAmps} A default breaker • {layout.booths.length} booths, {layout.outlets.length} outlets • Generated {generatedOn}
            </p>
          </div>
          <div className={`print-status ${audit.issues.length ? 'has-issues' : 'all-clear'}`}>
            <span aria-hidden="true">{audit.issues.length ? '!' : '✓'}</span> {summary}
          </div>
        </header>

        <div className="print-plan-frame">
          <FloorPlan layout={layout} audit={audit} showReach={showReach} readOnly />
          <MapLegend showReach={showReach} hasErrors={hasErrors} hasWarnings={hasWarnings} compact />
        </div>

        <section className="print-section">
          <h2>Safety Audit ({summary})</h2>
          <p className="muted">The checks use the geometry and outlet assignments in this plan. Confirm actual exits, access routes, outlet capacity, and shared circuits with venue staff.</p>
          <IssueList layout={layout} issues={audit.issues} />
        </section>

        <section className="print-section">
          <h2 id="booth-directory-heading">Booth Directory</h2>
          <table aria-labelledby="booth-directory-heading">
            <thead>
              <tr>
                <th scope="col">Booth</th>
                <th scope="col">Category</th>
                <th scope="col">Position (m)</th>
                <th scope="col">Size (m)</th>
                <th scope="col">Facing</th>
                <th scope="col">Power</th>
              </tr>
            </thead>
            <tbody>
              {layout.booths.map(booth => {
                const apps = layout.appliances.filter(item => item.boothId === booth.id);
                const powerText = apps.length
                  ? apps.map(app => `${app.applianceName} (${app.watts} W → ${outletById.get(app.outletId)?.label ?? app.outletId})`).join(', ')
                  : 'None';
                return (
                  <tr key={booth.id}>
                    <td>{booth.name}</td>
                    <td>{booth.category}</td>
                    <td>{(booth.x * .5).toFixed(1)}, {(booth.y * .5).toFixed(1)}</td>
                    <td className="nowrap">{(booth.widthCells * .5).toFixed(1)} × {(booth.heightCells * .5).toFixed(1)}</td>
                    <td>{facingLabel(booth.rotationDeg)}</td>
                    <td>{powerText}</td>
                  </tr>
                );
              })}
              {!layout.booths.length && <tr><td colSpan={6}>No booths in this venue.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="print-section">
          <h2 id="outlet-load-table-heading">Outlet Load Table ({layout.room.voltage} V)</h2>
          <table aria-labelledby="outlet-load-table-heading">
            <thead>
              <tr>
                <th scope="col">Outlet</th>
                <th scope="col">Wall</th>
                <th scope="col">Assigned Appliances</th>
                <th scope="col">Load</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              {audit.outletLoads.map((load, index) => {
                const outlet = layout.outlets[index];
                const apps = layout.appliances.filter(item => item.outletId === outlet.id);
                const appSummary = apps.length
                  ? apps.map(app => `${boothById.get(app.boothId)?.name ?? app.boothId}: ${app.applianceName} (${app.watts} W)`).join('; ')
                  : 'Unused';
                return (
                  <tr key={load.outletId}>
                    <td>{outlet.label}</td>
                    <td className="nowrap">{outlet.wall} wall ({(outlet.offsetCells * .5).toFixed(1)} m)</td>
                    <td>{appSummary}</td>
                    <td>{formatLoad(load)}</td>
                    <td>
                      <span className={`load-badge ${load.band}`}>
                        {loadBandSymbol(load.band)} {loadBandLabel(load.band)}
                      </span>
                    </td>
                  </tr>
                );
              })}
              {!audit.outletLoads.length && <tr><td colSpan={5}>No outlets in this venue.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="print-section">
          <h2 id="fixture-table-heading">Doors and Fixed Fixtures</h2>
          <table aria-labelledby="fixture-table-heading">
            <thead>
              <tr>
                <th scope="col">Item</th>
                <th scope="col">Type</th>
                <th scope="col">Location</th>
                <th scope="col">Size</th>
                <th scope="col">Modeled note</th>
              </tr>
            </thead>
            <tbody>
              {fixtureRows.map(row => (
                <tr key={row.id}>
                  <td>{row.label}</td>
                  <td>{row.kind}</td>
                  <td>{row.location}</td>
                  <td className="nowrap">{row.size}</td>
                  <td>{row.note}</td>
                </tr>
              ))}
              {!fixtureRows.length && <tr><td colSpan={5}>No doors or fixed fixtures in this venue.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="print-section">
          <h2 id="venue-checklist-heading">Venue Sign-off Checklist</h2>
          <p className="muted">
            ClearFloor models the layout only. These checks have to be made on site by venue staff
            before doors open. Tick each one on the printed copy.
          </p>
          <ul className="checklist" aria-labelledby="venue-checklist-heading">
            {venueChecklist.map(item => (
              <li key={item.id}>
                <span className="check-box" aria-hidden="true" />
                <span className="check-text">
                  <strong>{item.label}</strong>
                  <span className="check-hint">{item.hint}</span>
                </span>
              </li>
            ))}
          </ul>
          <p className="signoff-line">
            <span>Confirmed by (name)</span>
            <span>Date</span>
          </p>
        </section>

        <section className="print-section">
          <h2 id="assumptions-heading">Model Assumptions and Limits</h2>
          <h3>What the model assumes</h3>
          <ul className="assumptions">
            {modelAssumptions.map(item => <li key={item}>{item}</li>)}
          </ul>
          <h3>What this packet does not establish</h3>
          <ul className="assumptions limits">
            {modelLimits.map(item => <li key={item}>{item}</li>)}
          </ul>
        </section>
      </section>
    </div>
  );
});

export default function App() {
  const [initial] = useState(initialLayout);
  const [history, dispatch] = useReducer(historyReducer, initial.layout, createHistory);
  const [banner, setBanner] = useState<Banner | null>(initial.banner);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomLevel>(defaultZoomLevel);
  const [showReach, setShowReach] = useState(false);
  const [showIntro, setShowIntro] = useState(initialShowIntro);
  const [introFocusToken, setIntroFocusToken] = useState(0);
  const [printPreviewOpen, setPrintPreviewOpen] = useState(false);
  const [announcement, setAnnouncement] = useState({ text: '', token: 0 });
  const [focusRequest, setFocusRequest] = useState<{ key: string; token: number } | null>(null);
  const [auditGuideOpen, setAuditGuideOpen] = useState(false);
  const [preview, setPreview] = useState<{ valid: Solid; invalid: Solid | null } | null>(null);
  const planRef = useRef<SVGSVGElement>(null);
  const planSurfaceRef = useRef<HTMLDivElement>(null);
  const planHeadingRef = useRef<HTMLHeadingElement>(null);
  const inspectorHeadingRef = useRef<HTMLHeadingElement>(null);
  const introToggleRef = useRef<HTMLButtonElement>(null);
  const introHeadingRef = useRef<HTMLHeadingElement>(null);
  const pendingScrollCenterRef = useRef<{ rx: number; ry: number } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const printButtonRef = useRef<HTMLButtonElement>(null);
  const auditGuideOpenerRef = useRef<HTMLButtonElement | null>(null);
  const drag = useRef<Drag | null>(null);
  const committed = history.present;
  const layout = useMemo(() => editorLayout(committed, preview), [committed, preview]);
  // The committed audit is computed once per committed change. The editor follows the drag
  // preview, while the printed packet always describes the committed layout.
  const committedAudit = useMemo(() => auditLayout(committed), [committed]);
  const audit = useMemo(() => (preview ? auditLayout(layout) : committedAudit), [preview, layout, committedAudit]);
  const selectedBooth = layout.booths.find(booth => booth.id === selectedId);
  const selectedObstacle = layout.obstacles.find(obstacle => obstacle.id === selectedId);
  const selectedSolid = selectedBooth ?? selectedObstacle;
  const selectedOutlet = selectedSolid ? undefined : layout.outlets.find(outlet => outlet.id === selectedId);
  const selectedDoor = selectedSolid || selectedOutlet ? undefined : layout.doors.find(door => door.id === selectedId);
  const selectedOutletLoad = selectedOutlet
    ? audit.outletLoads.find(load => load.outletId === selectedOutlet.id)
    : undefined;
  const isModalOpen = printPreviewOpen || auditGuideOpen;
  const isZoomed = zoom > defaultZoomLevel;
  const hasErrors = audit.issues.some(issue => issue.severity === 'error');
  const hasWarnings = audit.issues.some(issue => issue.severity === 'warning');
  const summary = issueSummary(audit);
  const packetSummary = issueSummary(committedAudit);

  function edit(update: (current: Layout) => Layout) {
    dispatch({ type: 'edit', update });
  }

  /**
   * Clear a warning the plan has resolved. A refused room resize, a refused rotation and
   * a refused add each raise a warning; when that same action later succeeds the old
   * warning would contradict the plan, so it is cleared. A warning raised by a different
   * action, and any plain notice, is kept.
   */
  function clearWarning(kind: WarningKind) {
    setBanner(current => clearResolvedWarning(current, kind));
  }

  /**
   * Speak an editor result back. The plan is a visual surface, so a keyboard or
   * screen-reader user needs to hear what every edit did, and to hear it when an
   * edit is refused as well as when it succeeds.
   */
  function announce(text: string) {
    setAnnouncement(current => ({ text, token: current.token + 1 }));
  }

  /** Move DOM focus to the marker for a plan item, so the arrow keys work at once. */
  function focusPlanMarker(id: string) {
    const key = markerKeyFor(committed, id);
    if (!key) return;
    setFocusRequest(current => ({ key, token: (current?.token ?? 0) + 1 }));
  }

  function changeZoom(next: ZoomLevel) {
    if (next === zoom) return;
    const surface = planSurfaceRef.current;
    if (surface && surface.scrollWidth > 0 && surface.scrollHeight > 0) {
      pendingScrollCenterRef.current = {
        rx: (surface.scrollLeft + surface.clientWidth / 2) / surface.scrollWidth,
        ry: (surface.scrollTop + surface.clientHeight / 2) / surface.scrollHeight,
      };
    }
    setZoom(next);
  }

  function resetZoom() {
    pendingScrollCenterRef.current = null;
    setZoom(defaultZoomLevel);
    const surface = planSurfaceRef.current;
    if (surface) {
      surface.scrollLeft = 0;
      surface.scrollTop = 0;
    }
  }

  useLayoutEffect(() => {
    const surface = planSurfaceRef.current;
    if (!surface) return;
    if (zoom === defaultZoomLevel) {
      surface.scrollLeft = 0;
      surface.scrollTop = 0;
      pendingScrollCenterRef.current = null;
      return;
    }
    const pending = pendingScrollCenterRef.current;
    pendingScrollCenterRef.current = null;
    if (!pending) return;
    surface.scrollLeft = Math.max(0, pending.rx * surface.scrollWidth - surface.clientWidth / 2);
    surface.scrollTop = Math.max(0, pending.ry * surface.scrollHeight - surface.clientHeight / 2);
  }, [zoom]);

  function screenPoint(event: { clientX: number; clientY: number }): Cell | null {
    const matrix = planRef.current?.getScreenCTM();
    if (!matrix) return null;
    return new DOMPoint(event.clientX, event.clientY).matrixTransform(matrix.inverse());
  }

  function clearDrag() {
    const active = drag.current;
    drag.current = null;
    setPreview(null);
    if (active && planRef.current?.hasPointerCapture(active.pointerId)) {
      planRef.current.releasePointerCapture(active.pointerId);
    }
  }

  function startDrag(event: PointerEvent<SVGGElement>, solid: Solid) {
    event.stopPropagation();
    if (!isPrimarySelectionPointer(event) || !planRef.current || drag.current) return;
    const start = screenPoint(event);
    if (!start) return;
    setSelectedId(solid.id);
    drag.current = { pointerId: event.pointerId, solid, start, lastValid: solid };
    try {
      planRef.current.setPointerCapture(event.pointerId);
    } catch {
      // Ignore synthetic or unsupported pointer capture environments.
    }
  }

  function dragPosition(event: PointerEvent<SVGSVGElement>, active: Drag): Solid | null {
    const point = screenPoint(event);
    if (!point) return null;
    const { solid, start } = active;
    return { ...solid, ...clampPosition(solid, committed, solid.x + point.x - start.x, solid.y + point.y - start.y) };
  }

  function moveDrag(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || event.pointerId !== active.pointerId) return;
    const next = dragPosition(event, active);
    if (!next) return;
    const valid = canPlace(committed, next, next.id);
    if (valid) active.lastValid = next;
    const lastValid = active.lastValid;
    setPreview(previous => {
      const displayed = previous?.invalid ?? previous?.valid ?? active.solid;
      if (displayed.x === next.x && displayed.y === next.y && Boolean(previous?.invalid) === !valid) return previous;
      return { valid: lastValid, invalid: valid ? null : next };
    });
  }

  function endDrag(event: PointerEvent<SVGSVGElement>) {
    const active = drag.current;
    if (!active || event.pointerId !== active.pointerId) return;
    const next = dragPosition(event, active);
    const target = next && canPlace(committed, next, next.id) ? next : active.lastValid;
    clearDrag();
    if (target.x !== active.solid.x || target.y !== active.solid.y) {
      edit(current => updateSolid(current, target));
    }
  }

  function cancelDrag(event: PointerEvent<SVGSVGElement>) {
    if (event.pointerId === drag.current?.pointerId) clearDrag();
  }

  function nudge(solid: Solid, dx: number, dy: number) {
    if (drag.current) return;
    setSelectedId(solid.id);
    const next = nudgeSolid(committed, solid.id, dx, dy);
    if (!next) {
      announce(moveAnnouncement(solid, dx, dy, 'blocked'));
      return;
    }
    const moved = [...next.booths, ...next.obstacles].find(item => item.id === solid.id);
    if (!moved || (moved.x === solid.x && moved.y === solid.y)) {
      announce(moveAnnouncement(solid, dx, dy, 'edge'));
      return;
    }
    edit(() => next);
    announce(moveAnnouncement(moved, dx, dy, 'moved'));
  }

  function editFixtureByStep(id: string, step: -1 | 1, action: 'fixture-move' | 'door-width') {
    if (drag.current) return;
    setSelectedId(id);
    const applyStep = action === 'door-width' ? resizeDoor : nudgeFixture;
    const result = applyStep(committed, id, step);
    if (!result.ok) {
      setBanner(warningNotice(action, result.error));
      return;
    }
    edit(current => current === committed ? result.layout : applyStep(current, id, step).layout);
    clearWarning(action);
    const { fixture } = result;
    if ('widthCells' in fixture && action === 'door-width') {
      announce(doorWidthAnnouncement(fixture, result.layout.room.cellSizeMeters));
      return;
    }
    const offset = (fixture.offsetCells * result.layout.room.cellSizeMeters).toFixed(1);
    announce(`${fixture.label} moved to ${offset} m along the ${fixture.wall} wall.`);
  }

  function moveFixtureByStep(id: string, step: -1 | 1) {
    editFixtureByStep(id, step, 'fixture-move');
  }

  function resizeDoorByStep(id: string, step: -1 | 1) {
    editFixtureByStep(id, step, 'door-width');
  }

  function switchPreset(event: ChangeEvent<HTMLSelectElement>) {
    const preset = presets.find(item => item.id === event.target.value);
    if (!preset) return;
    clearDrag();
    resetZoom();
    setSelectedId(null);
    setBanner(null);
    const next = preset.create();
    edit(() => next);
    announce(presetAnnouncement(next.title, issueSummary(auditLayout(next))));
  }

  function addSolid(kind: 'booth' | 'obstacle') {
    clearDrag();
    const spot = firstFreeSpot(committed, kind === 'booth' ? 4 : 2);
    if (!spot) {
      setBanner(noSpaceNotice(kind));
      return;
    }
    const id = newSolidId(committed, kind);
    const booth: Booth = { ...spot, id, name: 'New Booth', category: 'Info', rotationDeg: 0 };
    const obstacle: Obstacle = { ...spot, id, label: 'Obstacle' };
    edit(current => kind === 'booth'
      ? { ...current, booths: [...current.booths, booth] }
      : { ...current, obstacles: [...current.obstacles, obstacle] });
    setSelectedId(id);
    // The room has room again, so a refusal from an earlier attempt no longer applies.
    clearWarning('no-space');
    announce(addAnnouncement(kind === 'booth' ? booth : obstacle));
  }

  function rotateBoothById(id: string) {
    clearDrag();
    setSelectedId(id);
    const next = rotateBoothInLayout(committed, id);
    if (!next) {
      setBanner(rotateBlockedNotice());
      const blocked = committed.booths.find(booth => booth.id === id);
      if (blocked) announce(rotateAnnouncement(blocked, 'blocked'));
      return;
    }
    edit(() => next);
    // The booth rotates, so a refusal from an earlier attempt no longer applies.
    clearWarning('rotate-blocked');
    const rotated = next.booths.find(booth => booth.id === id);
    if (rotated) announce(rotateAnnouncement(rotated, 'rotated'));
  }

  function applyRoomSize(widthCells: number, heightCells: number): boolean {
    clearDrag();
    const result = resizeRoom(committed, widthCells, heightCells);
    if (!result.ok) {
      setBanner(roomResizeNotice(result.error));
      return false;
    }
    if (result.layout !== committed) edit(() => result.layout);
    // The room resized, so a refusal from an earlier attempt no longer applies.
    clearWarning('room-size');
    return true;
  }

  function renameSolid(solid: Solid, value: string) {
    const name = value.trim();
    if (!name || name === solidName(solid)) return;
    announce(renameAnnouncement(name));
    edit(current => {
      const match = [...current.booths, ...current.obstacles].find(item => item.id === solid.id);
      if (!match) return current;
      return updateSolid(current, 'name' in match ? { ...match, name } : { ...match, label: name });
    });
  }

  function removeSolid(solid: Solid) {
    clearDrag();
    const remaining = committed.booths.length + committed.obstacles.length - 1;
    edit(current => 'name' in solid ? deleteBooth(current, solid.id) : deleteObstacle(current, solid.id));
    setSelectedId(null);
    planHeadingRef.current?.focus();
    announce(deleteAnnouncement(solid, remaining));
  }

  function showRoomSettings() {
    setSelectedId(null);
    inspectorHeadingRef.current?.focus();
  }

  /** Selecting a plan marker also says which item became the active item. */
  function selectOnPlan(id: string | null) {
    setSelectedId(id);
    if (!id) return;
    const solid = [...layout.booths, ...layout.obstacles].find(item => item.id === id);
    if (solid) {
      announce(selectionAnnouncement(solid));
      return;
    }
    const fixture = layout.doors.find(item => item.id === id) ?? layout.outlets.find(item => item.id === id);
    if (fixture) {
      focusPlanMarker(id);
      const widthHint = 'widthCells' in fixture ? ' Use left and right brackets or the Inspector to change its width.' : '';
      announce(`${fixture.label} selected. Use the arrow keys or Inspector buttons to move it along the wall.${widthHint}`);
    }
  }

  function selectIssue(issue: AuditIssue) {
    const target = issue.targetIds.find(id => committed.booths.some(booth => booth.id === id))
      ?? issue.targetIds[0];
    setSelectedId(target);
    const solid = [...committed.booths, ...committed.obstacles].find(item => item.id === target);
    const outlet = committed.outlets.find(item => item.id === target);
    const door = committed.doors.find(item => item.id === target);
    if (solid) announce(selectionAnnouncement(solid));
    else if (outlet) announce(outlet.label + ' selected. Its load is shown in the Inspector.');
    else if (door) announce(door.label + ' selected.');
    else announce(issue.title + ' selected.');
    focusPlanMarker(target);
  }

  async function copyShareLink() {
    const hash = encodeLayoutToHash(committed);
    if (hash.length > maxHashPayloadLength + '#l='.length) {
      setBanner({ message: 'This layout is too large for a share link. Use Export JSON to share it.', warning: true });
      return;
    }
    const url = new URL(window.location.href);
    url.hash = hash;
    try {
      await navigator.clipboard.writeText(url.href);
      setBanner({ message: 'Share link copied.' });
    } catch {
      setBanner({ message: 'Copy this share link using your browser’s copy command.', link: url.href });
    }
  }

  function exportJson() {
    const blob = new Blob([exportLayoutToJson(committed)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'clearfloor-layout.json';
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importJson(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    const result = await importLayoutFile(file);
    if (!result.ok) {
      setBanner({ message: result.error, warning: true });
      return;
    }
    clearDrag();
    resetZoom();
    setPrintPreviewOpen(false);
    setAuditGuideOpen(false);
    setSelectedId(null);
    edit(() => result.layout);
    setBanner({ message: `Imported ${result.layout.title}.` });
  }

  function changeHistory(type: 'undo' | 'redo') {
    clearDrag();
    clearWarning('fixture-move');
    clearWarning('door-width');
    setSelectedId(null);
    dispatch({ type });
    announce(historyAnnouncement(type));
  }

  function dismissIntro() {
    setShowIntro(false);
    persistIntroDismissed(true);
    introToggleRef.current?.focus();
  }

  function dismissBanner() {
    setBanner(null);
    planHeadingRef.current?.focus();
  }

  /**
   * The quick start panel sits below the workspace so the plan and the findings are
   * the first thing on screen. This button reveals it and moves the view there; the
   * panel's own Dismiss button is what closes it again.
   */
  function showQuickStart() {
    setShowIntro(true);
    persistIntroDismissed(false);
    setIntroFocusToken(token => token + 1);
  }

  function openAuditGuide(opener: HTMLButtonElement) {
    clearDrag();
    auditGuideOpenerRef.current = opener;
    setPrintPreviewOpen(false);
    setAuditGuideOpen(true);
  }

  function closeAuditGuide() {
    setAuditGuideOpen(false);
    window.requestAnimationFrame(() => auditGuideOpenerRef.current?.focus());
  }

  function openPrintPreview() {
    clearDrag();
    setAuditGuideOpen(false);
    setPrintPreviewOpen(true);
  }

  const closePrintPreview = useCallback(() => {
    setPrintPreviewOpen(false);
    window.requestAnimationFrame(() => printButtonRef.current?.focus());
  }, []);

  // Restore shared layout when a #l=... link is pasted or navigated in an already-open tab.
  const hashChangeRef = useRef<() => void>(() => {});
  hashChangeRef.current = () => {
    const hash = window.location.hash;
    if (!hash.startsWith('#l=')) return;
    clearDrag();
    setPrintPreviewOpen(false);
    setAuditGuideOpen(false);
    const shared = decodeLayoutFromHash(hash);
    if (shared) {
      resetZoom();
      setSelectedId(null);
      edit(() => shared);
      setBanner({ message: `Loaded shared layout: ${shared.title}.` });
    } else {
      setBanner({ message: 'This share link could not be read. Your current layout was kept.', warning: true });
    }
  };

  useEffect(() => {
    const onHashChange = () => hashChangeRef.current();
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  // Global keyboard shortcuts (TC-23). Keep latest handlers via ref so listener stays stable.
  const shortcutHandlerRef = useRef<(event: KeyboardEvent) => void>(() => {});
  shortcutHandlerRef.current = (event: KeyboardEvent) => {
    if (event.defaultPrevented) return;
    const command = resolveShortcut(event, {
      isEditableTarget: isEditableElement(event.target),
      isModalOpen,
    });
    if (!command) return;

    switch (command.type) {
      case 'deselect':
        event.preventDefault();
        if (printPreviewOpen) {
          closePrintPreview();
        } else if (auditGuideOpen) {
          closeAuditGuide();
        } else {
          clearDrag();
          if (inspectorHeadingRef.current?.parentElement?.contains(document.activeElement)) {
            showRoomSettings();
          } else {
            setSelectedId(null);
          }
        }
        break;
      case 'undo':
        event.preventDefault();
        if (history.past.length) changeHistory('undo');
        break;
      case 'redo':
        event.preventDefault();
        if (history.future.length) changeHistory('redo');
        break;
    }
  };

  useEffect(() => {
    if (introFocusToken > 0) introHeadingRef.current?.focus();
  }, [introFocusToken]);

  /**
   * Chromium ignores touch-action on SVG child elements, so a swipe that starts on a
   * booth is turned into a page pan and the pointer stream is cancelled before the
   * drag can finish. Cancelling the touchstart for draggable items keeps the gesture
   * with the editor; a swipe on empty floor still scrolls the page, or pans a zoomed plan.
   */
  useEffect(() => {
    const svg = planRef.current;
    if (!svg) return;
    const onTouchStart = (event: TouchEvent) => holdDragGesture(event);
    svg.addEventListener('touchstart', onTouchStart, { passive: false });
    return () => svg.removeEventListener('touchstart', onTouchStart);
  }, []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => shortcutHandlerRef.current(event);
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  return (
    <>
      <div className="app" inert={isModalOpen}>
        <header className="app-header">
          <div className="header-inner">
            <div className="brand">
              <span className="brand-symbol" aria-hidden="true"><i /><i /><i /></span>
              <div>
                <h1>ClearFloor</h1>
                <p>Modeled wheelchair, fire-exit and outlet checks</p>
              </div>
            </div>
            <label className="preset-control">
              <span>Venue preset</span>
              <select value={committed.presetId} onChange={switchPreset}>
                {!presets.some(preset => preset.id === committed.presetId)
                  && <option value={committed.presetId}>Imported venue</option>}
                {presets.map(preset => <option key={preset.id} value={preset.id}>{preset.title}</option>)}
              </select>
            </label>
            <span className={`audit-badge ${audit.issues.length ? 'has-issues' : 'all-clear'}`} role="status">
              <span aria-hidden="true">{audit.issues.length ? '!' : '✓'}</span> {summary}
            </span>
          </div>
        </header>

        <div className="toolbar-wrap">
          <div className="toolbar" role="group" aria-label="Layout tools">
            <div className="tool-group">
              <button type="button" onClick={() => changeHistory('undo')} disabled={!history.past.length}
                title="Undo (Ctrl/Cmd+Z)">Undo</button>
              <button type="button" onClick={() => changeHistory('redo')} disabled={!history.future.length}
                title="Redo (Ctrl/Cmd+Shift+Z or Ctrl+Y)">Redo</button>
              <button type="button" className="overlay-toggle" aria-pressed={showReach}
                onClick={() => setShowReach(current => !current)}><span className="toggle-dot" />Wheelchair Overlay</button>
            </div>
            <div className="tool-group">
              <button type="button" title="Copy a link that restores this layout"
                onClick={() => void copyShareLink()}>Copy Share Link</button>
              <button type="button" title="Save this layout as a JSON file"
                onClick={exportJson}>Export JSON</button>
              <button type="button" title="Open a layout from a JSON file"
                onClick={() => fileInput.current?.click()}>Import JSON</button>
              <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={event => void importJson(event)} />
              <button ref={printButtonRef} type="button" aria-haspopup="dialog"
                title="Preview the A4 setup packet, then print or save it as a PDF"
                onClick={openPrintPreview}>Print Packet</button>
              <button type="button" ref={introToggleRef} title="Show the 3-step quick start"
                onClick={showQuickStart}>Quick start</button>
              <button type="button" aria-haspopup="dialog" onClick={event => openAuditGuide(event.currentTarget)}>
                How the audits work
              </button>
            </div>
          </div>
        </div>

        <div className="visually-hidden" role="status">{!banner?.warning && banner?.message}</div>
        <div className="visually-hidden" role="alert">{banner?.warning && banner.message}</div>
        <div className="visually-hidden" role="status">
          <span key={announcement.token}>{announcement.text}</span>
        </div>
        {banner && (
          <div className={`banner${banner.warning ? ' banner-warning' : ''}`}>
            <div>
              {banner.message}
              {banner.link && <input type="text" aria-label="Share link" readOnly value={banner.link}
                onFocus={event => event.currentTarget.select()} />}
            </div>
            <button type="button" onClick={dismissBanner}>Dismiss notice</button>
          </div>
        )}

        <main className="workspace">
          <section className="plan-panel" aria-labelledby="plan-heading">
            <div className="plan-heading">
              <div>
                <h2 id="plan-heading" ref={planHeadingRef} tabIndex={-1}>{layout.title}</h2>
                <p>
                  {layout.room.widthCells * .5} × {layout.room.heightCells * .5} m
                  <span aria-hidden="true">/</span>0.5 m grid
                  {isZoomed && (
                    <>
                      <span aria-hidden="true">/</span>
                      <span>Zoomed {zoom}% (scroll or focus the plan to pan with arrow keys)</span>
                    </>
                  )}
                </p>
              </div>
              <div className="plan-actions">
                <div className="zoom-controls" role="group" aria-label="Floor plan zoom">
                  <button
                    type="button"
                    onClick={() => changeZoom(stepZoom(zoom, 'out'))}
                    aria-disabled={!canZoomOut(zoom)}
                    aria-label="Zoom out"
                    title="Zoom out">−</button>
                  <button
                    type="button"
                    className="zoom-readout"
                    onClick={() => { if (isZoomed) resetZoom(); }}
                    aria-disabled={!isZoomed}
                    aria-label={isZoomed ? `Zoom ${zoom}%, reset to 100%` : `Zoom ${zoom}%`}
                    title={isZoomed ? 'Reset zoom to 100%' : 'Zoom level'}>{zoom}%</button>
                  <button
                    type="button"
                    onClick={() => changeZoom(stepZoom(zoom, 'in'))}
                    aria-disabled={!canZoomIn(zoom)}
                    aria-label="Zoom in"
                    title="Zoom in">+</button>
                </div>
                <button className="primary-button" type="button" onClick={() => addSolid('booth')}>Add Booth</button>
                <button type="button" onClick={() => addSolid('obstacle')}>Add Obstacle</button>
              </div>
            </div>
            {layout.booths.length === 0 && (
              <p className="plan-empty-state">
                No booths in this venue yet. Click <strong>Add Booth</strong> above to place your first booth, or choose a preset from the top menu.
              </p>
            )}
            <div ref={planSurfaceRef} className={`plan-surface${isZoomed ? ' is-zoomed' : ''}`}
              tabIndex={isZoomed ? 0 : undefined} role={isZoomed ? 'group' : undefined}
              aria-label={isZoomed ? 'Pan the zoomed floor plan with arrow keys' : undefined}>
              <FloorPlan layout={layout} audit={audit} showReach={showReach} svgRef={planRef}
                zoomPercent={zoom}
                focusRequest={focusRequest}
                selectedId={selectedId} invalidPreview={preview?.invalid ?? null} onSelect={selectOnPlan}
                onDragStart={startDrag} onDragMove={moveDrag} onDragEnd={endDrag} onDragCancel={cancelDrag} onNudge={nudge}
                onFixtureNudge={moveFixtureByStep} onDoorResize={resizeDoorByStep}
                onRotate={rotateBoothById} onDelete={removeSolid} />
            </div>
            <MapLegend showReach={showReach} hasErrors={hasErrors} hasWarnings={hasWarnings} />
            <p className="shortcuts-hint">
              <span className="shortcuts-label">With a booth or obstacle focused</span>
              <span><kbd>↑</kbd><kbd>↓</kbd><kbd>←</kbd><kbd>→</kbd> Move 0.5 m</span>
              <span><kbd>R</kbd> Rotate booth</span>
              <span><kbd>Del</kbd> Delete</span>
            </p>
            <p className="shortcuts-hint">
              <span>Select a door or outlet to move it 0.5 m along its wall with arrow keys or Inspector buttons.</span>
              <span>With a door focused, <kbd>[</kbd> narrows and <kbd>]</kbd> widens it by 0.5 m.</span>
              <span><kbd>Ctrl</kbd>/<kbd>⌘</kbd><kbd>Z</kbd> Undo</span>
              <span><kbd>Ctrl</kbd>/<kbd>⌘</kbd><kbd>Shift</kbd><kbd>Z</kbd> Redo</span>
              <span><kbd>Esc</kbd> Clear selection or close dialog</span>
            </p>
          </section>

          <aside className="sidebar" aria-label="Layout details and audit">
            <section className="panel inspector" aria-labelledby="inspector-heading">
              <h2 id="inspector-heading" ref={inspectorHeadingRef} tabIndex={-1}>Inspector</h2>
              {selectedSolid ? (
                <>
                  <label className="field">
                    <span>{selectedBooth ? 'Booth name' : 'Obstacle label'}</span>
                    <input key={`${selectedSolid.id}:${solidName(selectedSolid)}`} maxLength={40}
                      defaultValue={solidName(selectedSolid)}
                      onBlur={event => {
                        const value = event.currentTarget.value.trim();
                        event.currentTarget.value = value || solidName(selectedSolid);
                        renameSolid(selectedSolid, value);
                      }}
                      onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                  </label>
                  {selectedBooth && (
                    <>
                      <label className="field">
                        <span>Category</span>
                        <select value={selectedBooth.category} onChange={event => {
                          const category = categories.find(item => item === event.target.value);
                          if (category) edit(current => ({
                            ...current,
                            booths: current.booths.map(booth => booth.id === selectedBooth.id ? { ...booth, category } : booth),
                          }));
                        }}>
                          {categories.map(category => <option key={category}>{category}</option>)}
                        </select>
                      </label>
                      <p className="inspector-dimensions">
                        Position ({(selectedBooth.x * .5).toFixed(1)}, {(selectedBooth.y * .5).toFixed(1)}) m
                        <span aria-hidden="true"> / </span>Size {(selectedBooth.widthCells * .5).toFixed(1)} × {(selectedBooth.heightCells * .5).toFixed(1)} m
                        <span aria-hidden="true"> / </span>Facing {facingLabel(selectedBooth.rotationDeg)}
                      </p>
                    </>
                  )}
                  <div className="inspector-actions">
                    {selectedBooth && <button type="button" onClick={() => rotateBoothById(selectedBooth.id)}>Rotate 90°</button>}
                    <button type="button" className="delete-button" onClick={() => removeSolid(selectedSolid)}>Delete</button>
                  </div>
                  {selectedBooth && (
                    <div className="appliances">
                      <h3>Appliances</h3>
                      {!layout.appliances.some(item => item.boothId === selectedBooth.id)
                        && <p className="muted">No appliances assigned to this booth.</p>}
                      {layout.appliances.filter(item => item.boothId === selectedBooth.id).map(appliance => (
                        <label className="field" key={appliance.id}>
                          <span>{appliance.applianceName} <span className="muted">({appliance.watts} W)</span></span>
                          <select aria-label={`${appliance.applianceName} (${appliance.watts} W) outlet`}
                            value={appliance.outletId}
                            onChange={event => {
                              const outletId = event.currentTarget.value;
                              edit(current => reassignApplianceOutlet(current, appliance.id, outletId));
                              const outletLabel = layout.outlets.find(outlet => outlet.id === outletId)?.label ?? outletId;
                              announce(outletReassignAnnouncement(appliance.applianceName, outletLabel));
                            }}>
                            {layout.outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.label}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              ) : selectedOutlet && selectedOutletLoad ? (
                <>
                  <div className="inspector-selected-head">
                    <h3>{selectedOutlet.label}</h3>
                    <span className={`load-badge ${selectedOutletLoad.band}`}>
                      <span aria-hidden="true">{loadBandSymbol(selectedOutletLoad.band)}</span> {loadBandLabel(selectedOutletLoad.band)}
                    </span>
                  </div>
                  <p className="inspector-dimensions">
                    {selectedOutlet.wall} wall ({(selectedOutlet.offsetCells * .5).toFixed(1)} m)
                    <span aria-hidden="true"> / </span>{formatLoad(selectedOutletLoad)}
                  </p>
                  <FixtureMoveControls wall={selectedOutlet.wall} onMove={step => moveFixtureByStep(selectedOutlet.id, step)} />
                  <div className="appliances">
                    <h3>Connected appliances</h3>
                    {!layout.appliances.some(item => item.outletId === selectedOutlet.id)
                      && <p className="muted">No appliances plugged into this outlet.</p>}
                    {layout.appliances.filter(item => item.outletId === selectedOutlet.id).map(appliance => {
                      const boothName = layout.booths.find(booth => booth.id === appliance.boothId)?.name ?? appliance.boothId;
                      return (
                        <label className="field" key={appliance.id}>
                          <span>{boothName} — {appliance.applianceName} <span className="muted">({appliance.watts} W)</span></span>
                          <select aria-label={`${boothName} — ${appliance.applianceName} (${appliance.watts} W) outlet`}
                            value={appliance.outletId}
                            onChange={event => {
                              const outletId = event.currentTarget.value;
                              edit(current => reassignApplianceOutlet(current, appliance.id, outletId));
                              const outletLabel = layout.outlets.find(outlet => outlet.id === outletId)?.label ?? outletId;
                              announce(outletReassignAnnouncement(appliance.applianceName, outletLabel));
                              inspectorHeadingRef.current?.focus();
                            }}>
                            {layout.outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.label}</option>)}
                          </select>
                        </label>
                      );
                    })}
                  </div>
                  <div className="inspector-actions">
                    <button type="button" onClick={showRoomSettings}>Back to room settings</button>
                  </div>
                </>
              ) : selectedDoor ? (
                <>
                  <div className="inspector-selected-head">
                    <h3>{selectedDoor.label}</h3>
                    <span className="issue-count-pill">{selectedDoor.kind === 'fire_exit' ? 'Fire exit' : 'Entrance'}</span>
                  </div>
                  <p className="inspector-dimensions">
                    {selectedDoor.wall} wall ({(selectedDoor.offsetCells * .5).toFixed(1)} m)
                    <span aria-hidden="true"> / </span>Width {(selectedDoor.widthCells * layout.room.cellSizeMeters).toFixed(1)} m
                  </p>
                  <FixtureMoveControls wall={selectedDoor.wall} onMove={step => moveFixtureByStep(selectedDoor.id, step)} />
                  <div className="inspector-actions" role="group" aria-label="Change door width">
                    <button type="button" onClick={() => resizeDoorByStep(selectedDoor.id, -1)}>Narrow by 0.5 m</button>
                    <button type="button" onClick={() => resizeDoorByStep(selectedDoor.id, 1)}>Widen by 0.5 m</button>
                  </div>
                  <p className="muted">
                    Changing the width keeps the start of the opening fixed.{' '}
                    {selectedDoor.kind === 'fire_exit'
                      ? 'The model checks whether a clear 1.5 m × 1.5 m footprint can reach this exit zone from an entrance.'
                      : 'Wheelchair reachability starts from every clear 1.5 × 1.5 m footprint inside this entrance clear zone. Keep the doorway clear so visitors can enter.'}
                  </p>
                  <div className="inspector-actions">
                    <button type="button" onClick={showRoomSettings}>Back to room settings</button>
                  </div>
                </>
              ) : (
                <>
                  <p className="muted inspector-empty">
                    Select a floor plan item with Enter, Space, or a click to inspect it, or adjust room settings below.
                  </p>
                  <p className="room-info">{layout.booths.length} booths <span aria-hidden="true">/</span> {layout.doors.length} doors <span aria-hidden="true">/</span> {layout.outlets.length} outlets</p>
                  <div className="room-fields">
                    <label className="field"><span>Room width (m)</span>
                      <input key={`w:${layout.room.widthCells}`} type="number"
                        min={minRoomWidthCells * layout.room.cellSizeMeters}
                        max={maxRoomWidthCells * layout.room.cellSizeMeters}
                        step={layout.room.cellSizeMeters}
                        defaultValue={layout.room.widthCells * layout.room.cellSizeMeters}
                        onBlur={event => {
                          const meters = event.currentTarget.valueAsNumber;
                          const cells = Math.round(meters / committed.room.cellSizeMeters);
                          if (!Number.isFinite(meters) || !applyRoomSize(cells, committed.room.heightCells)) {
                            event.currentTarget.value = String(committed.room.widthCells * committed.room.cellSizeMeters);
                          } else {
                            event.currentTarget.value = String(cells * committed.room.cellSizeMeters);
                          }
                        }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    </label>
                    <label className="field"><span>Room depth (m)</span>
                      <input key={`h:${layout.room.heightCells}`} type="number"
                        min={minRoomHeightCells * layout.room.cellSizeMeters}
                        max={maxRoomHeightCells * layout.room.cellSizeMeters}
                        step={layout.room.cellSizeMeters}
                        defaultValue={layout.room.heightCells * layout.room.cellSizeMeters}
                        onBlur={event => {
                          const meters = event.currentTarget.valueAsNumber;
                          const cells = Math.round(meters / committed.room.cellSizeMeters);
                          if (!Number.isFinite(meters) || !applyRoomSize(committed.room.widthCells, cells)) {
                            event.currentTarget.value = String(committed.room.heightCells * committed.room.cellSizeMeters);
                          } else {
                            event.currentTarget.value = String(cells * committed.room.cellSizeMeters);
                          }
                        }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    </label>
                    <label className="field"><span>Room voltage</span>
                      <select value={layout.room.voltage} onChange={event => {
                        const voltage = Number(event.target.value) as Voltage;
                        edit(current => ({ ...current, room: { ...current.room, voltage } }));
                      }}>
                        {voltages.map(voltage => <option key={voltage} value={voltage}>{voltage} V</option>)}
                      </select>
                    </label>
                    <label className="field"><span>Default breaker (A)</span>
                      <input key={layout.room.defaultBreakerAmps} type="number"
                        min={minBreakerAmps} max={maxBreakerAmps} step="any"
                        defaultValue={layout.room.defaultBreakerAmps}
                        onBlur={event => {
                          const amps = event.currentTarget.valueAsNumber;
                          if (isValidBreakerAmps(amps)) {
                            if (amps !== committed.room.defaultBreakerAmps) {
                              edit(current => ({ ...current, room: { ...current.room, defaultBreakerAmps: amps } }));
                            }
                            event.currentTarget.value = String(amps);
                          } else {
                            event.currentTarget.value = String(committed.room.defaultBreakerAmps);
                          }
                        }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    </label>
                  </div>
                </>
              )}
            </section>
            <Scoreboard layout={layout} audit={audit} summary={summary} onIssue={selectIssue} onOpenAuditGuide={openAuditGuide} />
          </aside>
        </main>

        {showIntro && (
          <section className="intro-panel" aria-labelledby="intro-heading">
            <div className="intro-top">
              <div>
                <h2 id="intro-heading" ref={introHeadingRef} tabIndex={-1}>Quick start</h2>
                <p className="muted">Plan an event layout and review modeled access routes, fire-exit clearance, and outlet loads.</p>
              </div>
              <button type="button" onClick={dismissIntro}>Dismiss</button>
            </div>
            <ol className="intro-steps">
              <li>
                <span className="step-num" aria-hidden="true">1</span>
                <div>
                  <strong>Start from a preset</strong>
                  <p>Gym Fair (3 Issues Demo) is already open. Community Market Hall shows the loud/quiet check; Blank Venue starts empty.</p>
                </div>
              </li>
              <li>
                <span className="step-num" aria-hidden="true">2</span>
                <div>
                  <strong>Drag &amp; arrange booths</strong>
                  <p>Drag booths on the 0.5 m grid (or nudge with arrow keys) and assign wall outlets in the Inspector.</p>
                </div>
              </li>
              <li>
                <span className="step-num" aria-hidden="true">3</span>
                <div>
                  <strong>Watch the audit update</strong>
                  <p>Turn on Wheelchair Overlay to see the modeled route, select an issue in the Safety Scoreboard to open the item it names, then use Copy Share Link or Print Packet.</p>
                </div>
              </li>
            </ol>
          </section>
        )}
      </div>
      <AuditGuideModal open={auditGuideOpen} onClose={closeAuditGuide} />
      <PrintPacket
        layout={committed}
        audit={committedAudit}
        summary={packetSummary}
        showReach={showReach}
        isPreview={printPreviewOpen}
        onClose={closePrintPreview}
      />
    </>
  );
}
