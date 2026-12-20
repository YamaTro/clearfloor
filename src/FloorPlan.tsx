import { useId } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { cellKey, doorClearZone, outletPoint } from './lib/audit';
import type { AuditResult, Booth, Layout, Obstacle, Rect } from './lib/types';
import { doorAriaLabel, isPrimarySelectionPointer, isSelectionActivationKey, outletAriaLabel } from './lib/ux';

export type Solid = Booth | Obstacle;
export const categoryStyles = {
  Food: 'food', 'Tech/Demo': 'tech', 'Stage/Loud': 'stage', 'Quiet/Sensory': 'quiet', Info: 'info',
};

export function solidName(solid: Solid): string {
  return 'name' in solid ? solid.name : solid.label;
}

interface Props {
  layout: Layout;
  audit: AuditResult;
  showReach: boolean;
  selectedId?: string | null;
  invalidPreview?: Solid | null;
  zoomPercent?: number;
  svgRef?: RefObject<SVGSVGElement | null>;
  readOnly?: boolean;
  onSelect?: (id: string | null) => void;
  onDragStart?: (event: PointerEvent<SVGGElement>, solid: Solid) => void;
  onDragMove?: (event: PointerEvent<SVGSVGElement>) => void;
  onDragEnd?: (event: PointerEvent<SVGSVGElement>) => void;
  onDragCancel?: (event: PointerEvent<SVGSVGElement>) => void;
  onNudge?: (solid: Solid, dx: number, dy: number) => void;
}

function labelLines(label: string, rect: Rect): string[] {
  const columns = Math.max(1, Math.floor((rect.widthCells - 0.3) / 0.235));
  const rows = Math.max(1, Math.floor((rect.heightCells - 0.2) / 0.53));
  const lines: string[] = [];
  let line = '';
  for (let word of label.trim().split(/\s+/)) {
    if (line && line.length + word.length + 1 > columns) {
      lines.push(line);
      line = '';
    }
    while (word.length > columns) {
      lines.push(word.slice(0, columns));
      word = word.slice(columns);
    }
    line = line ? `${line} ${word}` : word;
  }
  if (line) lines.push(line);
  if (lines.length <= rows) return lines;
  return [...lines.slice(0, rows - 1), lines[rows - 1].slice(0, columns - 1) + '…'];
}

function SolidDrawing({ solid, issueSeverity }: { solid: Solid; issueSeverity?: 'error' | 'warning' }) {
  const { x, y, widthCells, heightCells } = solid;
  const name = solidName(solid);
  const lines = labelLines(name, solid);
  const booth = 'category' in solid ? solid : null;
  const front = booth && {
    0: [x + widthCells / 2, y + heightCells, 0],
    90: [x + widthCells, y + heightCells / 2, -90],
    180: [x + widthCells / 2, y, 180],
    270: [x, y + heightCells / 2, 90],
  }[booth.rotationDeg];
  const badgeX = x + widthCells - 0.42;
  const badgeY = y + 0.42;
  return (
    <>
      <rect className="solid-shape" x={x} y={y} width={widthCells} height={heightCells} rx={0.11} />
      <text className="solid-label" x={x + widthCells / 2}
        y={y + heightCells / 2 - (lines.length - 1) * 0.265} textAnchor="middle" dominantBaseline="central">
        {lines.map((line, index) => (
          <tspan key={index} x={x + widthCells / 2} dy={index === 0 ? 0 : 0.53}>{line}</tspan>
        ))}
      </text>
      {front && (
        <path className="front-mark" d="M-.29,-.31 H.29 L0,.03 Z"
          transform={`translate(${front[0]} ${front[1]}) rotate(${front[2]})`} />
      )}
      {issueSeverity && (
        <g className={`solid-issue-badge ${issueSeverity}`} aria-hidden="true">
          <circle cx={badgeX} cy={badgeY} r="0.34" />
          <text x={badgeX} y={badgeY + 0.02} textAnchor="middle" dominantBaseline="central">
            {issueSeverity === 'error' ? '!' : '△'}
          </text>
        </g>
      )}
    </>
  );
}

function reachPath(layout: Layout, reachable: Set<string>): string {
  const { widthCells, heightCells } = layout.room;
  const runs: string[] = [];
  for (let y = 0; y < heightCells; y++) {
    let start = -1;
    for (let x = 0; x <= widthCells; x++) {
      if (x < widthCells && reachable.has(cellKey(x, y))) {
        if (start === -1) start = x;
      } else if (start !== -1) {
        runs.push(`M${start} ${y}h${x - start}v1H${start}Z`);
        start = -1;
      }
    }
  }
  return runs.join('');
}

const directions: Record<string, [number, number]> = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

export function FloorPlan(props: Props) {
  const { layout, audit, showReach, selectedId = null, invalidPreview = null, zoomPercent = 100, svgRef, readOnly = false,
    onSelect, onDragStart, onDragMove, onDragEnd, onDragCancel, onNudge } = props;
  const patternId = useId();
  const { widthCells: width, heightCells: height } = layout.room;
  const viewBoxWidth = width + 7.2;
  const viewBoxHeight = height + 3.7;
  const zoomed = !readOnly && zoomPercent > 100;
  const solids = [...layout.booths, ...layout.obstacles];
  const issueSeverityByTarget = new Map<string, 'error' | 'warning'>();
  const cordWarningOutlets = new Set<string>();
  const outletLoadById = new Map(audit.outletLoads.map(load => [load.outletId, load]));
  const warningCells = new Set<string>();
  const errorCells = new Set<string>();
  for (const issue of audit.issues) {
    const set = issue.severity === 'error' ? errorCells : warningCells;
    for (const cell of issue.cells) set.add(cellKey(cell.x, cell.y));
    if (issue.ruleCode === 'CORD_CROSSING') {
      for (const id of issue.targetIds) cordWarningOutlets.add(id);
    }
    for (const id of issue.targetIds) {
      if (issue.severity === 'error' || !issueSeverityByTarget.has(id)) {
        issueSeverityByTarget.set(id, issue.severity);
      }
    }
  }
  const outline = (cells: Set<string>) => [...cells].map(key => {
    const [x, y] = key.split(',');
    return `M${x} ${y}h1v1h-1Z`;
  }).join('');

  function handleKey(event: KeyboardEvent<SVGGElement>, solid: Solid) {
    if (readOnly) return;
    const direction = directions[event.key];
    if (direction && !event.ctrlKey && !event.metaKey && !event.altKey) {
      event.preventDefault();
      event.stopPropagation();
      onNudge?.(solid, ...direction);
    } else if (isSelectionActivationKey(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      onSelect?.(solid.id);
    }
  }

  function handleMarkerPointerDown(event: PointerEvent<SVGGElement>, id: string) {
    if (readOnly) return;
    event.stopPropagation();
    if (!isPrimarySelectionPointer(event)) return;
    onSelect?.(id);
  }

  function handleMarkerKey(event: KeyboardEvent<SVGGElement>, id: string) {
    if (readOnly) return;
    if (isSelectionActivationKey(event.key)) {
      event.preventDefault();
      event.stopPropagation();
      onSelect?.(id);
    }
  }

  const reachD = showReach ? reachPath(layout, audit.reachableCells) : '';

  return (
    <svg ref={svgRef}
      className={`floor-svg${readOnly ? ' floor-svg-print' : ''}${zoomed ? ' floor-svg-zoomed' : ''}`}
      style={zoomed ? { width: `${zoomPercent}%`, aspectRatio: `${viewBoxWidth} / ${viewBoxHeight}` } : undefined}
      viewBox={`-3.6 -1.85 ${viewBoxWidth} ${viewBoxHeight}`}
      preserveAspectRatio="xMidYMid meet"
      role={readOnly ? 'img' : 'group'}
      aria-label={readOnly ? `${layout.title} floor plan` : 'Interactive floor plan'}
      onPointerDown={readOnly ? undefined : event => {
        if (isPrimarySelectionPointer(event)) onSelect?.(null);
      }}
      onPointerMove={readOnly ? undefined : onDragMove}
      onPointerUp={readOnly ? undefined : onDragEnd}
      onPointerCancel={readOnly ? undefined : onDragCancel}
      onLostPointerCapture={readOnly ? undefined : onDragCancel}>
      <defs>
        <pattern id={`${patternId}-minor`} width="1" height="1" patternUnits="userSpaceOnUse">
          <path d="M0 1V0H1" className="grid-minor" />
        </pattern>
        <pattern id={`${patternId}-major`} width="2" height="2" patternUnits="userSpaceOnUse">
          <path d="M0 2V0H2" className="grid-major" />
        </pattern>
        {(['entrance', 'fire_exit'] as const).map(kind => (
          <pattern key={kind} id={`${patternId}-${kind}`} width=".44" height=".44"
            patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <path d="M0 0V.44" className={`door-hatch ${kind}`} />
          </pattern>
        ))}
        <pattern id={`${patternId}-reach-dots`} width=".6" height=".6" patternUnits="userSpaceOnUse">
          <rect width=".6" height=".6" className="reachable-fill" />
          <circle cx=".3" cy=".3" r=".065" className="reachable-dot" />
        </pattern>
        <pattern id={`${patternId}-warning-hatch`} width=".42" height=".42"
          patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width=".42" height=".42" className="warning-bg" />
          <path d="M0 0V.42" className="warning-stripe" />
        </pattern>
        <pattern id={`${patternId}-error-hatch`} width=".4" height=".4"
          patternUnits="userSpaceOnUse" patternTransform="rotate(-45)">
          <rect width=".4" height=".4" className="error-bg" />
          <path d="M0 0V.4 M0 .2H.4" className="error-stripe" />
        </pattern>
      </defs>
      <rect width={width} height={height} className="room-fill" />
      {showReach && reachD && <path d={reachD} fill={`url(#${patternId}-reach-dots)`} />}
      <rect width={width} height={height} fill={`url(#${patternId}-minor)`} />
      <rect width={width} height={height} fill={`url(#${patternId}-major)`} />
      <rect width={width} height={height} className="room-border" />
      {layout.doors.map(door => {
        const zone = doorClearZone(layout.room, door);
        const horizontal = door.wall === 'N' || door.wall === 'S';
        const outer = door.wall === 'N' || door.wall === 'W' ? 0 : horizontal ? height : width;
        const mid = door.offsetCells + door.widthCells / 2;
        const nameX = horizontal ? mid : outer + (door.wall === 'W' ? -.24 : .24);
        const nameY = horizontal ? outer + (door.wall === 'N' ? -.5 : .82) : mid + .12;
        const anchor = horizontal ? 'middle' : door.wall === 'W' ? 'end' : 'start';
        const edge = horizontal
          ? `M${door.offsetCells} ${outer}h${door.widthCells}`
          : `M${outer} ${door.offsetCells}v${door.widthCells}`;
        const doorSeverity = issueSeverityByTarget.get(door.id);
        const doorLabel = doorAriaLabel(door, doorSeverity);
        const isSelected = selectedId === door.id;
        return (
          <g
            className={`door ${door.kind}${readOnly ? '' : ' interactive'}${isSelected ? ' selected-marker' : ''}`}
            key={door.id}
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            aria-label={readOnly ? undefined : doorLabel}
            aria-pressed={readOnly ? undefined : isSelected}
            onPointerDown={readOnly ? undefined : event => handleMarkerPointerDown(event, door.id)}
            onKeyDown={readOnly ? undefined : event => handleMarkerKey(event, door.id)}
            onClick={readOnly ? undefined : event => {
              event.stopPropagation();
              if (event.detail === 0) onSelect?.(door.id);
            }}>
            <title>{readOnly ? door.label : doorLabel}</title>
            <rect className="door-zone" x={zone.x} y={zone.y} width={zone.widthCells} height={zone.heightCells}
              fill={`url(#${patternId}-${door.kind})`} />
            {!readOnly && <path className="door-edge-hit" d={edge} />}
            <path className="door-edge" d={edge} />
            <text className="wall-label" x={nameX} y={nameY} textAnchor={anchor}>{door.label}</text>
          </g>
        );
      })}
      {solids.map(solid => {
        const severity = 'category' in solid ? issueSeverityByTarget.get(solid.id) : undefined;
        const label = severity
          ? `${solidName(solid)} (${severity === 'error' ? 'Safety error' : 'Safety warning'})`
          : solidName(solid);
        return (
          <g key={solid.id}
            className={`solid ${'category' in solid ? categoryStyles[solid.category] : 'obstacle'}${selectedId === solid.id ? ' selected' : ''}`}
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            aria-label={readOnly ? undefined : label}
            aria-pressed={readOnly ? undefined : selectedId === solid.id}
            onPointerDown={readOnly ? undefined : event => onDragStart?.(event, solid)}
            onKeyDown={readOnly ? undefined : event => handleKey(event, solid)}
            onClick={readOnly ? undefined : event => {
              if (event.detail === 0) onSelect?.(solid.id);
            }}>
            <title>{label}</title>
            <SolidDrawing solid={solid} issueSeverity={severity} />
          </g>
        );
      })}
      <g className="issue-map" aria-hidden="true">
        {warningCells.size > 0 && (
          <path className="warning-cells" d={outline(warningCells)} fill={`url(#${patternId}-warning-hatch)`} />
        )}
        {errorCells.size > 0 && (
          <path className="error-cells" d={outline(errorCells)} fill={`url(#${patternId}-error-hatch)`} />
        )}
      </g>
      {layout.outlets.map(outlet => {
        const { x, y } = outletPoint(layout.room, outlet);
        const horizontal = outlet.wall === 'N' || outlet.wall === 'S';
        const outletSeverity = issueSeverityByTarget.get(outlet.id);
        const outletLoad = outletLoadById.get(outlet.id);
        const hasCordWarning = cordWarningOutlets.has(outlet.id);
        const hasIssue = outletSeverity !== undefined;
        const textX = horizontal ? x : x + (outlet.wall === 'W' ? -.38 : .38);
        const textY = horizontal ? y + (outlet.wall === 'N' ? -.54 : .86) : y + .12;
        const prefix = outletSeverity === 'error' ? '! ' : outletSeverity === 'warning' ? '△ ' : '';
        const statusTitle = outletSeverity === 'error'
          ? `${outlet.label} (Overloaded)`
          : outletSeverity === 'warning'
            ? `${outlet.label} (Cord warning)`
            : outlet.label;
        const outletLabel = outletAriaLabel(outlet, {
          loadBand: outletLoad?.band,
          issueSeverity: outletSeverity,
          hasCordWarning,
        });
        const isSelected = selectedId === outlet.id;
        return (
          <g
            key={outlet.id}
            className={`outlet${outletSeverity ? ` outlet-${outletSeverity}` : ''}${readOnly ? '' : ' interactive'}${isSelected ? ' selected-marker' : ''}`}
            role={readOnly ? undefined : 'button'}
            tabIndex={readOnly ? undefined : 0}
            aria-label={readOnly ? undefined : outletLabel}
            aria-pressed={readOnly ? undefined : isSelected}
            onPointerDown={readOnly ? undefined : event => handleMarkerPointerDown(event, outlet.id)}
            onKeyDown={readOnly ? undefined : event => handleMarkerKey(event, outlet.id)}
            onClick={readOnly ? undefined : event => {
              event.stopPropagation();
              if (event.detail === 0) onSelect?.(outlet.id);
            }}>
            <title>{readOnly ? statusTitle : outletLabel}</title>
            {!readOnly && <circle className="outlet-hit" cx={x} cy={y} r=".75" />}
            {hasIssue && <circle className="outlet-ring" cx={x} cy={y} r=".36" />}
            <circle className="outlet-dot" cx={x} cy={y} r=".2" />
            <text className="wall-label" x={textX} y={textY}
              textAnchor={horizontal ? 'middle' : outlet.wall === 'W' ? 'end' : 'start'}>
              {prefix}{outlet.label}
            </text>
          </g>
        );
      })}
      {invalidPreview && <g className="solid invalid-preview"><SolidDrawing solid={invalidPreview} /></g>}
    </svg>
  );
}
