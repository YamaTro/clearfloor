import { useMemo, useReducer, useRef, useState } from 'react';
import type { ChangeEvent, PointerEvent } from 'react';
import { FloorPlan, categoryStyles, solidName } from './FloorPlan';
import type { Solid } from './FloorPlan';
import { auditLayout, canPlace } from './lib/audit';
import { presetA, presets } from './lib/presets';
import { clampPosition, createHistory, decodeLayoutFromHash, deleteBooth, encodeLayoutToHash,
  exportLayoutToJson, historyReducer, importLayoutFromJson, maxHashPayloadLength, maxRoomHeightCells,
  maxRoomWidthCells, minRoomHeightCells, minRoomWidthCells, moveSolid, resizeRoom, rotateBoothInLayout,
  updateSolid } from './lib/state';
import { categories, voltages } from './lib/types';
import type { AuditIssue, AuditResult, Cell, Layout, OutletLoad, Rect, Voltage } from './lib/types';

interface Banner {
  message: string;
  link?: string;
  warning?: boolean;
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
  return `${load.loadWatts} W / ${load.limitWatts} W (${load.percent.toFixed(1)}%)`;
}

function IssueList({ issues, onSelect }: { issues: AuditIssue[]; onSelect?: (issue: AuditIssue) => void }) {
  if (!issues.length) return <p className="clear-result">All six audit rules passed.</p>;
  return (
    <ul className="issue-list">
      {issues.map(issue => {
        const details = (
          <>
            <span className="issue-title">
              <span className={`issue-icon ${issue.severity}`} aria-label={issue.severity}>{issue.severity === 'error' ? '!' : '△'}</span>
              {issue.title}
            </span>
            <span className="issue-message">{issue.message}</span>
          </>
        );
        return (
          <li key={issue.id}>
            {onSelect
              ? <button type="button" className="issue-entry" onClick={() => onSelect(issue)}>{details}</button>
              : details}
          </li>
        );
      })}
    </ul>
  );
}

function Scoreboard({ layout, audit, onIssue }: { layout: Layout; audit: AuditResult; onIssue: (issue: AuditIssue) => void }) {
  return (
    <section className="panel scoreboard" aria-labelledby="scoreboard-heading">
      <h2 id="scoreboard-heading">Safety Scoreboard</h2>
      <IssueList issues={audit.issues} onSelect={onIssue} />
      <h3>Electrical Circuits</h3>
      {audit.outletLoads.length === 0 && <p className="muted">No outlets in this venue.</p>}
      <ul className="circuits">
        {audit.outletLoads.map((load, index) => (
          <li key={load.outletId}>
            <div className="circuit-label">
              <strong>{layout.outlets[index].label}</strong><span>{formatLoad(load)}</span>
            </div>
            <div className="load-track" aria-hidden="true">
              <div className={`load-fill ${load.band}`} style={{ width: `${Math.min(100, load.percent)}%` }} />
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}

function PrintPacket({ layout, audit, summary }: { layout: Layout; audit: AuditResult; summary: string }) {
  return (
    <section className="print-packet">
      <h1>{layout.title}</h1>
      <h2>Safety Audit</h2>
      <p>{summary}</p>
      <IssueList issues={audit.issues} />
      <h2>Booth Directory</h2>
      <table>
        <thead><tr><th>Booth</th><th>Category</th><th>Position (m)</th><th>Size (m)</th></tr></thead>
        <tbody>
          {layout.booths.map(booth => (
            <tr key={booth.id}>
              <td>{booth.name}</td><td>{booth.category}</td>
              <td>{booth.x * .5}, {booth.y * .5}</td>
              <td>{booth.widthCells * .5} × {booth.heightCells * .5}</td>
            </tr>
          ))}
          {!layout.booths.length && <tr><td colSpan={4}>No booths in this venue.</td></tr>}
        </tbody>
      </table>
      <h2>Electrical Circuits</h2>
      <table>
        <thead><tr><th>Outlet</th><th>Load</th><th>Band</th></tr></thead>
        <tbody>
          {audit.outletLoads.map((load, index) => (
            <tr key={load.outletId}><td>{layout.outlets[index].label}</td><td>{formatLoad(load)}</td><td>{load.band}</td></tr>
          ))}
          {!audit.outletLoads.length && <tr><td colSpan={3}>No outlets in this venue.</td></tr>}
        </tbody>
      </table>
    </section>
  );
}

export default function App() {
  const [initial] = useState(initialLayout);
  const [history, dispatch] = useReducer(historyReducer, initial.layout, createHistory);
  const [banner, setBanner] = useState<Banner | null>(initial.banner);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [showReach, setShowReach] = useState(false);
  const [preview, setPreview] = useState<{ valid: Solid; invalid: Solid | null } | null>(null);
  const planRef = useRef<SVGSVGElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const drag = useRef<Drag | null>(null);
  const committed = history.present;
  const layout = useMemo(() => preview ? updateSolid(committed, preview.valid) : committed, [committed, preview]);
  const audit = useMemo(() => auditLayout(layout), [layout]);
  const selectedBooth = layout.booths.find(booth => booth.id === selectedId);
  const selectedObstacle = layout.obstacles.find(obstacle => obstacle.id === selectedId);
  const summary = audit.issues.length
    ? `${audit.issues.length} Safety ${audit.issues.length === 1 ? 'Issue' : 'Issues'} Found`
    : '100% Safe & Accessible';

  function edit(update: (current: Layout) => Layout) {
    dispatch({ type: 'edit', update });
  }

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
    if (!event.isPrimary || event.button !== 0 || !planRef.current || drag.current) return;
    const start = screenPoint(event);
    if (!start) return;
    setSelectedId(solid.id);
    drag.current = { pointerId: event.pointerId, solid, start, lastValid: solid };
    planRef.current.setPointerCapture(event.pointerId);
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
    const next = moveSolid(committed, solid.id, solid.x + dx, solid.y + dy);
    if (!next) return;
    const moved = [...next.booths, ...next.obstacles].find(item => item.id === solid.id);
    if (moved && (moved.x !== solid.x || moved.y !== solid.y)) edit(() => next);
  }

  function switchPreset(event: ChangeEvent<HTMLSelectElement>) {
    const preset = presets.find(item => item.id === event.target.value);
    if (!preset) return;
    clearDrag();
    setSelectedId(null);
    setBanner(null);
    const next = preset.create();
    edit(() => next);
  }

  function addSolid(kind: 'booth' | 'obstacle') {
    clearDrag();
    const spot = firstFreeSpot(committed, kind === 'booth' ? 4 : 2);
    if (!spot) {
      setBanner({ message: `There is no open space for another ${kind}.`, warning: true });
      return;
    }
    const id = newSolidId(committed, kind);
    edit(current => kind === 'booth'
      ? { ...current, booths: [...current.booths, { ...spot, id, name: 'New Booth', category: 'Info', rotationDeg: 0 }] }
      : { ...current, obstacles: [...current.obstacles, { ...spot, id, label: 'Obstacle' }] });
    setSelectedId(id);
  }

  function rotateBooth() {
    clearDrag();
    if (!selectedBooth) return;
    const next = rotateBoothInLayout(committed, selectedBooth.id);
    if (!next) {
      setBanner({ message: 'Move the booth into open space before rotating it.', warning: true });
      return;
    }
    edit(() => next);
  }

  function applyRoomSize(widthCells: number, heightCells: number): boolean {
    clearDrag();
    const result = resizeRoom(committed, widthCells, heightCells);
    if (!result.ok) {
      setBanner({ message: result.error, warning: true });
      return false;
    }
    if (result.layout !== committed) edit(() => result.layout);
    return true;
  }

  function renameSolid(solid: Solid, value: string) {
    const name = value.trim();
    if (!name || name === solidName(solid)) return;
    edit(current => {
      const match = [...current.booths, ...current.obstacles].find(item => item.id === solid.id);
      if (!match) return current;
      return updateSolid(current, 'name' in match ? { ...match, name } : { ...match, label: name });
    });
  }

  function removeSolid(solid: Solid) {
    clearDrag();
    edit(current => 'name' in solid ? deleteBooth(current, solid.id) : {
      ...current, obstacles: current.obstacles.filter(obstacle => obstacle.id !== solid.id),
    });
    setSelectedId(null);
  }

  function selectIssue(issue: AuditIssue) {
    const target = issue.targetIds.find(id => committed.booths.some(booth => booth.id === id))
      ?? issue.targetIds[0];
    setSelectedId(target);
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
    try {
      const imported = importLayoutFromJson(await file.text());
      if (!imported) {
        setBanner({ message: 'Choose a valid ClearFloor layout using schema version 1.', warning: true });
        return;
      }
      clearDrag();
      setSelectedId(null);
      edit(() => imported);
      setBanner({ message: `Imported ${imported.title}.` });
    } catch {
      setBanner({ message: 'The selected file could not be read.', warning: true });
    }
  }

  function changeHistory(type: 'undo' | 'redo') {
    clearDrag();
    setSelectedId(null);
    dispatch({ type });
  }

  const selectedSolid = selectedBooth ?? selectedObstacle;
  return (
    <>
      <div className="app">
        <header className="app-header">
          <div className="header-inner">
            <div className="brand">
              <span className="brand-symbol" aria-hidden="true"><i /><i /><i /></span>
              <div>
                <h1>ClearFloor</h1>
                <p>Accessible &amp; Safe Event Floor Planner</p>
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
              <button type="button" onClick={() => changeHistory('undo')} disabled={!history.past.length}>Undo</button>
              <button type="button" onClick={() => changeHistory('redo')} disabled={!history.future.length}>Redo</button>
              <button type="button" className="overlay-toggle" aria-pressed={showReach}
                onClick={() => setShowReach(current => !current)}><span className="toggle-dot" />Wheelchair Overlay</button>
            </div>
            <div className="tool-group">
              <button type="button" onClick={() => void copyShareLink()}>Copy Share Link</button>
              <button type="button" onClick={exportJson}>Export JSON</button>
              <button type="button" onClick={() => fileInput.current?.click()}>Import JSON</button>
              <input ref={fileInput} type="file" accept=".json,application/json" hidden onChange={event => void importJson(event)} />
              <button type="button" onClick={() => window.print()}>Print Packet</button>
            </div>
          </div>
        </div>

        {banner && (
          <div className={`banner${banner.warning ? ' banner-warning' : ''}`}>
            <div role={banner.warning ? 'alert' : 'status'}>
              {banner.message}
              {banner.link && <input type="text" aria-label="Share link" readOnly value={banner.link}
                onFocus={event => event.currentTarget.select()} />}
            </div>
            <button type="button" onClick={() => setBanner(null)}>Dismiss</button>
          </div>
        )}

        <main className="workspace">
          <section className="plan-panel" aria-labelledby="plan-heading">
            <div className="plan-heading">
              <div>
                <h2 id="plan-heading">{layout.title}</h2>
                <p>{layout.room.widthCells * .5} × {layout.room.heightCells * .5} m <span aria-hidden="true">/</span> 0.5 m grid</p>
              </div>
              <div className="plan-actions">
                <button className="primary-button" type="button" onClick={() => addSolid('booth')}>Add Booth</button>
                <button type="button" onClick={() => addSolid('obstacle')}>Add Obstacle</button>
              </div>
            </div>
            <div className="plan-surface">
              <FloorPlan layout={layout} audit={audit} showReach={showReach} svgRef={planRef}
                selectedId={selectedId} invalidPreview={preview?.invalid ?? null} onSelect={setSelectedId}
                onDragStart={startDrag} onDragMove={moveDrag} onDragEnd={endDrag} onDragCancel={cancelDrag} onNudge={nudge} />
            </div>
            <ul className="map-legend" aria-label="Floor plan legend">
              {categories.map(category => (
                <li key={category}><span className={`swatch ${categoryStyles[category]}`} />{category}</li>
              ))}
              <li><span className="swatch obstacle" />Obstacle</li>
              <li><span className="swatch entrance" />Entrance</li>
              <li><span className="swatch fire_exit" />Fire exit</li>
              <li><span className="swatch outlet-swatch" />Outlet</li>
              {showReach && <li><span className="swatch reach-swatch" />Wheelchair reach</li>}
            </ul>
          </section>

          <aside className="sidebar" aria-label="Layout details and audit">
            <section className="panel inspector" aria-labelledby="inspector-heading">
              <h2 id="inspector-heading">Inspector</h2>
              {selectedSolid ? (
                <>
                  <label className="field">
                    <span>{selectedBooth ? 'Booth name' : 'Obstacle label'}</span>
                    <input key={`${selectedSolid.id}:${solidName(selectedSolid)}`} defaultValue={solidName(selectedSolid)}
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
                        Position ({selectedBooth.x * .5}, {selectedBooth.y * .5}) m
                        <span aria-hidden="true"> / </span>Size {selectedBooth.widthCells * .5} × {selectedBooth.heightCells * .5} m
                      </p>
                    </>
                  )}
                  <div className="inspector-actions">
                    {selectedBooth && <button type="button" onClick={rotateBooth}>Rotate 90°</button>}
                    <button type="button" className="delete-button" onClick={() => removeSolid(selectedSolid)}>Delete</button>
                  </div>
                  {selectedBooth && (
                    <div className="appliances">
                      <h3>Appliances</h3>
                      {!layout.appliances.some(item => item.boothId === selectedBooth.id)
                        && <p className="muted">No appliances assigned.</p>}
                      {layout.appliances.filter(item => item.boothId === selectedBooth.id).map(appliance => (
                        <label className="field" key={appliance.id}>
                          <span>{appliance.applianceName} <span className="muted">({appliance.watts} W)</span></span>
                          <select aria-label={`${appliance.applianceName} outlet`} value={appliance.outletId}
                            onChange={event => {
                              const outletId = event.currentTarget.value;
                              edit(current => ({
                                ...current,
                                appliances: current.appliances.map(item => item.id === appliance.id ? { ...item, outletId } : item),
                              }));
                            }}>
                            {layout.outlets.map(outlet => <option key={outlet.id} value={outlet.id}>{outlet.label}</option>)}
                          </select>
                        </label>
                      ))}
                    </div>
                  )}
                </>
              ) : (
                <>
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
                      <input key={layout.room.defaultBreakerAmps} type="number" step="any" defaultValue={layout.room.defaultBreakerAmps}
                        onBlur={event => {
                          const amps = event.currentTarget.valueAsNumber;
                          if (amps > 0 && Number.isFinite(amps * 230)) {
                            if (amps !== committed.room.defaultBreakerAmps) {
                              edit(current => ({ ...current, room: { ...current.room, defaultBreakerAmps: amps } }));
                            }
                          } else {
                            event.currentTarget.value = String(committed.room.defaultBreakerAmps);
                          }
                        }}
                        onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
                    </label>
                  </div>
                  <p className="muted inspector-help">Drag a booth or obstacle to move it. Use the arrow keys when it has focus.</p>
                </>
              )}
            </section>
            <Scoreboard layout={layout} audit={audit} onIssue={selectIssue} />
          </aside>
        </main>
      </div>
      <PrintPacket layout={layout} audit={audit} summary={summary} />
    </>
  );
}
