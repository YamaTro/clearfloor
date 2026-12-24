import { auditLayout, canPlace, reachableCellCount } from '../src/lib/audit';
import { presetA, presets } from '../src/lib/presets';
import { clampPosition, editorLayout } from '../src/lib/state';
import type { Layout } from '../src/lib/types';
import { issueFixHints } from '../src/lib/ux';
import { denseLayout, denseLayoutWithAisle } from './layouts';

// vite-node runs the probes with the Node globals.
declare const process: { version: string };

const warmups = 120;
const runs = 400;

function measure(label: string, work: (index: number) => number) {
  for (let index = 0; index < warmups; index++) work(index);
  const samples: number[] = [];
  let outputCount = 0;
  for (let index = 0; index < runs; index++) {
    const started = performance.now();
    outputCount += work(index);
    samples.push(performance.now() - started);
  }
  samples.sort((a, b) => a - b);
  const median = (samples[runs / 2 - 1] + samples[runs / 2]) / 2;
  const p95 = samples[Math.ceil(runs * 0.95) - 1];
  const max = samples[runs - 1];
  console.log(
    label.padEnd(36) + ' median ' + median.toFixed(3).padStart(7) + ' ms' +
    '   p95 ' + p95.toFixed(3).padStart(7) + ' ms' +
    '   max ' + max.toFixed(3).padStart(7) + ' ms',
  );
  return outputCount;
}

function describeLayout(layout: Layout) {
  const { widthCells, heightCells } = layout.room;
  const audit = auditLayout(layout);
  return `${layout.title} (${widthCells}x${heightCells}, ${layout.booths.length} booths, ` +
    `${layout.appliances.length} appliances, ${audit.issues.length} issues, ${reachableCellCount(audit)} reachable cells)`;
}

/**
 * One sample starts with a room-space move to a different grid position. It uses the same
 * clamp, collision check, last-valid layout, audit and fix hints as App's preview. The
 * refused trace begins after the booth has reached its last valid position. This probe
 * has no pointer dispatch, coordinate transform, React rendering, DOM, or paint.
 */
function measureDrag(layout: Layout, label: string, offsets: number[], lastValidOffset: number, expectedValid: boolean) {
  const solid = layout.booths[0];
  const lastValid = { ...solid, x: solid.x + lastValidOffset };
  if (!canPlace(layout, lastValid, solid.id) || offsets.some(offset =>
    canPlace(layout, { ...solid, x: solid.x + offset }, solid.id) !== expectedValid
  )) {
    throw new Error('Unexpected placement in drag fixture: ' + label);
  }

  const hintCount = measure(label, index => {
    const x = solid.x + offsets[index % offsets.length];
    const next = { ...solid, ...clampPosition(solid, layout, x, solid.y) };
    const valid = canPlace(layout, next, solid.id);
    const preview = { valid: valid ? next : lastValid, invalid: valid ? null : next };
    const editing = editorLayout(layout, preview);
    return issueFixHints(auditLayout(editing).issues, editing).length;
  });
  console.log('  ' + hintCount + ' fix hints generated across timed samples');
}

const dense = denseLayout(10, 8, 40);
const withAisle = denseLayoutWithAisle();
const gym = presetA();

console.log(`ClearFloor audit and drag recomputation | Node ${process.version}`);
console.log(`${warmups} warm-ups and ${runs} samples per workload (ms per call or move)`);
console.log('\nauditLayout only');
for (const layout of [...presets.map(preset => preset.create()), dense, withAisle]) {
  console.log(describeLayout(layout));
  measure('  auditLayout', () => auditLayout(layout).issues.length);
}

console.log('\nDrag recomputation from grid input through fix hints (no DOM)');
measureDrag(gym, 'Gym Fair / valid', [1, 2, 1, 0], 0, true);
measureDrag(gym, 'Gym Fair / refused', [5, 6, 7, 6], 4, false);
measureDrag(withAisle, 'Dense Hall with Aisle / valid', [1, 2, 1, 0], 0, true);
measureDrag(withAisle, 'Dense Hall with Aisle / refused', [3, 4, 5, 4], 2, false);

console.log('\nFix-hint generation only (audit precomputed)');
const denseIssues = auditLayout(withAisle).issues;
measure('Dense Hall with Aisle', () => issueFixHints(denseIssues, withAisle).length);
