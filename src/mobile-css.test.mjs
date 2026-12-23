import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

/**
 * Small-viewport stylesheet contract (pass 24).
 *
 * Vitest stubs CSS module imports, so the stylesheet is read from disk here. The
 * rules below are the ones the 375 px and 320 px headless Chromium measurements in
 * the pass 24 report depend on: plan markers that stay tappable, a page that still
 * scrolls under the plan, and a print preview that does not push sideways.
 */

const stylesheet = readFileSync(new URL('./styles.css', import.meta.url), 'utf8');

/** The CSS text of one rule, e.g. ".floor-svg { ... }". */
function cssRule(selector) {
  const start = stylesheet.indexOf(selector + ' {');
  expect(start, `rule not found: ${selector}`).toBeGreaterThan(-1);
  const end = stylesheet.indexOf('}', start);
  return stylesheet.slice(start, end + 1);
}

/** The whole @media block that starts at the given query. */
function mediaBlock(query) {
  const start = stylesheet.indexOf('@media ' + query);
  expect(start, `media query not found: ${query}`).toBeGreaterThan(-1);
  let depth = 0;
  for (let index = start; index < stylesheet.length; index++) {
    if (stylesheet[index] === '{') depth++;
    else if (stylesheet[index] === '}') {
      depth--;
      if (depth === 0) return stylesheet.slice(start, index + 1);
    }
  }
  throw new Error('unterminated media block: ' + query);
}

describe('plan marker touch targets', () => {
  it('sizes the invisible hit areas in CSS pixels so a 320 px screen keeps a 24 px target', () => {
    for (const selector of ['.solid-hit', '.door-edge-hit', '.outlet-hit']) {
      const rule = cssRule(selector);
      expect(rule, selector).toContain('vector-effect: non-scaling-stroke');
      expect(rule, selector).toContain('pointer-events: stroke');
      const width = Number(rule.match(/stroke-width:\s*(\d+)/)?.[1] ?? '0');
      expect(width, selector).toBeGreaterThanOrEqual(12);
    }
  });

  it('keeps the outlet hover and focus paint off the invisible hit area', () => {
    expect(stylesheet).not.toContain('.outlet.interactive:hover .outlet-hit');
    expect(stylesheet).not.toContain('.outlet.interactive:focus-visible .outlet-hit');
    expect(stylesheet).toContain('.outlet.interactive:hover .outlet-halo');
    expect(stylesheet).toContain('.outlet.interactive:focus-visible .outlet-halo');
  });
});

describe('small-viewport stylesheet contract', () => {
  it('lets a swipe on empty floor scroll the page instead of dragging the plan', () => {
    expect(cssRule('.floor-svg')).toContain('touch-action: pan-x pan-y');
  });

  it('gives every button, input and select a 40 px touch height on a phone', () => {
    const mobile = mediaBlock('(max-width: 768px)');
    expect(mobile).toContain('button, input:not([type="file"]), select { min-block-size: 40px; }');
    expect(mobile).toContain('.text-link-button { min-block-size: 40px; }');
  });

  it('scrolls a wide packet table inside its own section on screen', () => {
    expect(cssRule('.print-section')).toContain('overflow-x: auto');
  });

  it('prints the packet without the screen scroll container', () => {
    expect(mediaBlock('print')).toContain('.print-section { margin-top: 4.5mm; overflow: visible; }');
  });
});
