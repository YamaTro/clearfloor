import { auditLayout } from '../src/lib/audit';
import { presetA, presetB } from '../src/lib/presets';
import { denseLayout } from './layouts';

// The bench scripts run under vite-node, which provides the Node globals directly.
declare const process: { version: string };

/**
 * Local, reproducible performance probe for the ClearFloor audit engine.
 *
 * Run with: npm run bench
 *
 * The editor re-runs `auditLayout` for every drag preview, so the per-audit cost
 * is the floor for editor responsiveness.
 */

function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
    min: sorted[0],
    max: sorted[sorted.length - 1],
  };
}

function measure(label: string, layout: Parameters<typeof auditLayout>[0], runs = 100) {
  for (let index = 0; index < 20; index++) auditLayout(layout);
  const samples: number[] = [];
  for (let index = 0; index < runs; index++) {
    const started = performance.now();
    auditLayout(layout);
    samples.push(performance.now() - started);
  }
  const result = stats(samples);
  const issues = auditLayout(layout).issues.length;
  console.log(
    label.padEnd(32) + ' median ' + result.median.toFixed(2).padStart(7) + ' ms' +
    '   p95 ' + result.p95.toFixed(2).padStart(7) + ' ms' +
    '   max ' + result.max.toFixed(2).padStart(7) + ' ms' +
    '   (' + issues + ' issues)',
  );
  return result;
}

/**
 * Simulates one drag: the editor re-runs the audit for every pointer move, so the
 * per-move cost decides whether the plan keeps up with the pointer.
 */
function measureDrag(label: string, layout: Parameters<typeof auditLayout>[0], moves: number) {
  const solid = layout.booths[0];
  const started = performance.now();
  for (let move = 0; move < moves; move++) {
    const moved = { ...solid, x: solid.x + (move % 3), y: solid.y };
    auditLayout({ ...layout, booths: layout.booths.map(booth => booth.id === solid.id ? moved : booth) });
  }
  const total = performance.now() - started;
  console.log(
    label.padEnd(32) + ' ' + String(moves).padStart(4) + ' pointer moves = ' +
    total.toFixed(1).padStart(8) + ' ms   (' + (total / moves).toFixed(2) + ' ms per move)',
  );
  return total / moves;
}

console.log('ClearFloor audit benchmark');
console.log('node ' + process.version);
console.log('');
console.log('auditLayout cost');
measure('preset A (Gym Fair, 40x28)', presetA());
measure('preset B (Market Hall, 32x24)', presetB());
const dense = denseLayout(10, 8, 40);
measure('dense hall 60x40, 80 booths', dense);
measure('dense hall, 0 appliances', denseLayout(10, 8, 0));
measure('dense hall, 120 appliances', denseLayout(10, 8, 120));
measure('dense hall, 1 booth', denseLayout(1, 1, 0));
console.log('');
console.log('drag simulation (audit per pointer move)');
measureDrag('preset A (Gym Fair, 40x28)', presetA(), 100);
measureDrag('dense hall 60x40, 80 booths', dense, 100);
