import { useId } from 'react';
import type { KeyboardEvent, PointerEvent, RefObject } from 'react';
import { cellKey, doorClearZone, outletPoint } from './lib/audit';
import type { AuditResult, Booth, Layout, Obstacle, Rect } from './lib/types';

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
  selectedId: string | null;
  invalidPreview: Solid | null;
  svgRef: RefObject<SVGSVGElement | null>;
  onSelect: (id: string | null) => void;
  onDragStart: (event: PointerEvent<SVGGElement>, solid: Solid) => void;
  onDragMove: (event: PointerEvent<SVGSVGElement>) => void;
  onDragEnd: (event: PointerEvent<SVGSVGElement>) => void;
  onDragCancel: (event: PointerEvent<SVGSVGElement>) => void;
  onNudge: (solid: Solid, dx: number, dy: number) => void;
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

function SolidDrawing({ solid }: { solid: Solid }) {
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
  const { layout, audit, showReach, selectedId, invalidPreview, svgRef, onSelect,
    onDragStart, onDragMove, onDragEnd, onDragCancel, onNudge } = props;
  const patternId = useId();
  const { widthCells: width, heightCells: height } = layout.room;
  const solids = [...layout.booths, ...layout.obstacles];
  const issueTargets = new Set(audit.issues.flatMap(issue => issue.targetIds));
  const warningCells = new Set<string>();
  const errorCells = new Set<string>();
  for (const issue of audit.issues) {
    const set = issue.severity === 'error' ? errorCells : warningCells;
    for (const cell of issue.cells) set.add(cellKey(cell.x, cell.y));
  }
  const outline = (cells: Set<string>) => [...cells].map(key => {
    const [x, y] = key.split(',');
    return `M${x} ${y}h1v1h-1Z`;
  }).join('');

  function handleKey(event: KeyboardEvent<SVGGElement>, solid: Solid) {
    const direction = directions[event.key];
    if (direction) {
      event.preventDefault();
      onNudge(solid, ...direction);
    } else if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      onSelect(solid.id);
    }
  }

  return (
    <svg ref={svgRef} className="floor-svg" viewBox={`-3.4 -1.65 ${width + 6.8} ${height + 3.3}`}
      role="group" aria-label="Interactive floor plan"
      onPointerDown={() => onSelect(null)} onPointerMove={onDragMove}
      onPointerUp={onDragEnd} onPointerCancel={onDragCancel} onLostPointerCapture={onDragCancel}>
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
      </defs>
      <rect width={width} height={height} className="room-fill" />
      {showReach && <path className="reachable-fill" d={reachPath(layout, audit.reachableCells)} />}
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
        return (
          <g className={`door ${door.kind}${selectedId === door.id ? ' selected-marker' : ''}`} key={door.id}>
            <title>{door.label}</title>
            <rect className="door-zone" x={zone.x} y={zone.y} width={zone.widthCells} height={zone.heightCells}
              fill={`url(#${patternId}-${door.kind})`} />
            <path className="door-edge" d={edge} />
            <text className="wall-label" x={nameX} y={nameY} textAnchor={anchor}>{door.label}</text>
          </g>
        );
      })}
      {solids.map(solid => (
        <g key={solid.id} className={`solid ${'category' in solid ? categoryStyles[solid.category] : 'obstacle'}${selectedId === solid.id ? ' selected' : ''}`}
          role="button" tabIndex={0} aria-label={solidName(solid)} aria-pressed={selectedId === solid.id}
          onPointerDown={event => onDragStart(event, solid)} onKeyDown={event => handleKey(event, solid)}
          onClick={event => {
            if (event.detail === 0) onSelect(solid.id);
          }}>
          <title>{solidName(solid)}</title>
          <SolidDrawing solid={solid} />
        </g>
      ))}
      <g className="issue-map" aria-hidden="true">
        <path className="warning-cells" d={outline(warningCells)} />
        <path className="error-cells" d={outline(errorCells)} />
      </g>
      {layout.outlets.map(outlet => {
        const { x, y } = outletPoint(layout.room, outlet);
        const horizontal = outlet.wall === 'N' || outlet.wall === 'S';
        const textX = horizontal ? x : x + (outlet.wall === 'W' ? -.35 : .35);
        const textY = horizontal ? y + (outlet.wall === 'N' ? -.5 : .82) : y + .12;
        return (
          <g key={outlet.id} className={`outlet${issueTargets.has(outlet.id) ? ' outlet-issue' : ''}${selectedId === outlet.id ? ' selected-marker' : ''}`}>
            <title>{outlet.label}</title>
            <circle cx={x} cy={y} r=".19" />
            <text className="wall-label" x={textX} y={textY}
              textAnchor={horizontal ? 'middle' : outlet.wall === 'W' ? 'end' : 'start'}>{outlet.label}</text>
          </g>
        );
      })}
      {invalidPreview && <g className="solid invalid-preview"><SolidDrawing solid={invalidPreview} /></g>}
    </svg>
  );
}
