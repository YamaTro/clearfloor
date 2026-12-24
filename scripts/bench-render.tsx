import { renderToStaticMarkup } from 'react-dom/server';
import { FloorPlan } from '../src/FloorPlan';
import { auditLayout } from '../src/lib/audit';
import { presetA } from '../src/lib/presets';
import { denseLayout } from './layouts';

// The bench scripts run under vite-node, which provides the Node globals directly.
declare const process: { version: string };

/**
 * Static markup probe for the floor plan. This exercises React's server renderer
 * without a browser, mounted DOM, React reconciliation, or paint.
 *
 * Run with: npm run bench
 */

function stats(samples: number[]) {
  const sorted = [...samples].sort((a, b) => a - b);
  return {
    median: sorted[Math.floor(sorted.length / 2)],
    p95: sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * 0.95))],
    max: sorted[sorted.length - 1],
  };
}

function measure(label: string, render: () => string, runs = 60) {
  for (let index = 0; index < 10; index++) render();
  const samples: number[] = [];
  let size = 0;
  for (let index = 0; index < runs; index++) {
    const started = performance.now();
    size = render().length;
    samples.push(performance.now() - started);
  }
  const result = stats(samples);
  console.log(
    label.padEnd(38) + ' median ' + result.median.toFixed(2).padStart(7) + ' ms' +
    '   p95 ' + result.p95.toFixed(2).padStart(7) + ' ms' +
    '   max ' + result.max.toFixed(2).padStart(7) + ' ms' +
    '   (' + (size / 1024).toFixed(1) + ' KiB markup)',
  );
  return result;
}

const dense = denseLayout(10, 8, 40);
const denseAudit = auditLayout(dense);
const presetAudit = auditLayout(presetA());

console.log('ClearFloor render benchmark');
console.log('node ' + process.version + '');
console.log('');
console.log('floor plan render cost (one plan per call)');
measure('preset A interactive plan', () => renderToStaticMarkup(
  <FloorPlan layout={presetA()} audit={presetAudit} showReach={false} />,
));
measure('preset A print plan (readOnly)', () => renderToStaticMarkup(
  <FloorPlan layout={presetA()} audit={presetAudit} showReach={false} readOnly />,
));
measure('preset A print plan + reach overlay', () => renderToStaticMarkup(
  <FloorPlan layout={presetA()} audit={presetAudit} showReach readOnly />,
));
measure('dense hall interactive plan', () => renderToStaticMarkup(
  <FloorPlan layout={dense} audit={denseAudit} showReach={false} />,
));
measure('dense hall print plan (readOnly)', () => renderToStaticMarkup(
  <FloorPlan layout={dense} audit={denseAudit} showReach={false} readOnly />,
));
measure('dense hall print plan + reach overlay', () => renderToStaticMarkup(
  <FloorPlan layout={dense} audit={denseAudit} showReach readOnly />,
));
