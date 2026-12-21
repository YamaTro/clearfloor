import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App, { AuditGuideModal } from './App';
import { presetC } from './lib/presets';
import { encodeLayoutToHash } from './lib/state';

function renderApp(hash = ''): string {
  vi.stubGlobal('window', {
    location: { hash },
    localStorage: { getItem: () => null },
  });
  return renderToStaticMarkup(<App />);
}

afterEach(() => vi.unstubAllGlobals());

describe('audit results', () => {
  it('keeps the meter in range while reporting the actual overloaded percentage', () => {
    const markup = renderApp();
    const meters = markup.match(/<div\b[^>]*\brole="meter"[^>]*>/g) ?? [];

    const overloadedMeter = meters.find(meter => meter.includes('aria-label="Outlet B load"'));
    expect(overloadedMeter).toContain('aria-valuemin="0"');
    expect(overloadedMeter).toContain('aria-valuemax="100"');
    expect(overloadedMeter).toContain('aria-valuenow="100"');
    expect(overloadedMeter).toContain('aria-valuetext="2200 W / 1500 W (146.7%) — Overloaded"');

    const typicalMeter = meters.find(meter => meter.includes('aria-label="Outlet D load"'));
    expect(typicalMeter).toContain('aria-valuenow="30"');
    const emptyMeter = meters.find(meter => meter.includes('aria-label="Outlet C load"'));
    expect(emptyMeter).toContain('aria-valuenow="0"');
  });

  it('reports zero modeled issues in the header, scoreboard, and print packet', () => {
    const markup = renderApp(encodeLayoutToHash(presetC()));

    expect(markup).toMatch(/class="audit-badge all-clear"[^>]*>.*?0 modeled issues<\/span>/);
    expect(markup).toContain('<span class="issue-count-pill">0 modeled issues</span>');
    expect(markup).toMatch(/class="print-status all-clear"[^>]*>.*?0 modeled issues<\/div>/);
    expect(markup).toContain('<h2>Safety Audit (0 modeled issues)</h2>');
    expect(markup.match(/<p class="clear-result">No issues found in modeled checks\.<\/p>/g)).toHaveLength(2);
    expect(markup).toContain('Review modeled issues and fix hints in the Safety Scoreboard');
    expect(markup).not.toContain('100% Safe &amp; Accessible');
  });

  it('describes the scope and threshold of the engine benchmark in the guide', () => {
    const markup = renderToStaticMarkup(<AuditGuideModal open onClose={() => {}} />);

    expect(markup).toContain('100 audit runs after warm-up on the 40 × 28-cell Gym Fair preset');
    expect(markup).toContain('median and 95th-percentile audit times below 10 ms');
    expect(markup).toContain('Browser drag and rendering times are outside the benchmark’s scope.');
    expect(markup).toContain('Confirm actual capacity and shared circuits with venue staff.');
  });
});
