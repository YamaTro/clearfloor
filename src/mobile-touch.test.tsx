import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App from './App';
import { presetA } from './lib/presets';
import { holdDragGesture, isDraggableSolidTarget } from './lib/ux';

/**
 * Small-viewport and touch contract (pass 24).
 *
 * The headless Chromium check in the pass 24 report measured the rendered result at
 * 375 px and 320 px. These tests lock in the behaviour that measurement depends on,
 * so a later change cannot silently reopen the drag/scroll conflict or drop the
 * invisible hit areas that keep every plan marker tappable on a phone.
 * The stylesheet rules this relies on are asserted in mobile-css.test.mjs.
 */

function renderApp(hash = ''): string {
  vi.stubGlobal('window', {
    location: { hash },
    localStorage: { getItem: () => null },
  });
  return renderToStaticMarkup(<App />);
}

afterEach(() => vi.unstubAllGlobals());

describe('touch drag guard', () => {
  it('claims a touch that starts on a draggable plan item', () => {
    const insideSolid = { closest: (selector: string) => (selector === '.solid' ? {} : null) };
    expect(isDraggableSolidTarget(insideSolid as unknown as EventTarget)).toBe(true);
  });

  it('leaves a touch on empty floor, on a door and on an outlet alone', () => {
    const notASolid = { closest: () => null };
    expect(isDraggableSolidTarget(notASolid as unknown as EventTarget)).toBe(false);
    expect(isDraggableSolidTarget(null)).toBe(false);
    expect(isDraggableSolidTarget({} as unknown as EventTarget)).toBe(false);
  });

  it('cancels the default only for a draggable plan item', () => {
    let prevented = 0;
    const cancel = () => { prevented++; };
    holdDragGesture({
      target: { closest: (selector: string) => (selector === '.solid' ? {} : null) } as unknown as EventTarget,
      preventDefault: cancel,
    });
    expect(prevented).toBe(1);
    holdDragGesture({
      target: { closest: () => null } as unknown as EventTarget,
      preventDefault: cancel,
    });
    expect(prevented).toBe(1);
  });
});

describe('plan marker touch targets', () => {
  it('gives every draggable item and every outlet an invisible hit area', () => {
    const [editor, packet] = renderApp().split('<section class="print-packet"');
    const layout = presetA();

    expect(editor.match(/class="solid-hit"/g)).toHaveLength(layout.booths.length + layout.obstacles.length);
    expect(editor.match(/class="outlet-hit"/g)).toHaveLength(layout.outlets.length);
    expect(editor.match(/class="outlet-halo"/g)).toHaveLength(layout.outlets.length);

    // The printed copy is read-only: it carries no invisible hit areas.
    expect(packet).not.toContain('solid-hit');
    expect(packet).not.toContain('outlet-hit');
    expect(packet).not.toContain('outlet-halo');
  });
});
