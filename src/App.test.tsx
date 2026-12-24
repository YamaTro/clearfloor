import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import App, { AuditGuideModal, noSpaceNotice, roomResizeNotice, rotateBlockedNotice } from './App';
import { venueChecklist } from './lib/packet';
import { presetA, presetC } from './lib/presets';
import { encodeLayoutToHash, moveSolid, reassignApplianceOutlet } from './lib/state';
import { ruleCodes } from './lib/types';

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
    expect(markup).toContain('select an issue in the Safety Scoreboard to open the item it names');
    expect(markup).not.toContain('100% Safe &amp; Accessible');
  });

  it('renders the documented Gym Fair walkthrough as 3, then 1, then 0 modeled issues', () => {
    const gym = presetA();
    const nudged = moveSolid(moveSolid(gym, 'book-swap', 8, 6)!, 'book-swap', 9, 6)!;
    const fixed = reassignApplianceOutlet(nudged, 'gym-kettle', 'outlet-c');

    const start = renderApp(encodeLayoutToHash(gym));
    expect(start).toMatch(/class="audit-badge has-issues"[^>]*>.*?3 modeled issues<\/span>/);
    expect(start).toContain('<span class="issue-count-pill">3 modeled issues</span>');

    const middle = renderApp(encodeLayoutToHash(nudged));
    expect(middle).toMatch(/class="audit-badge has-issues"[^>]*>.*?1 modeled issue<\/span>/);
    expect(middle).toContain('<span class="issue-count-pill">1 modeled issue</span>');
    expect(middle).toContain('Breaker overloaded');
    expect(middle).not.toContain('Booth is unreachable');

    const end = renderApp(encodeLayoutToHash(fixed));
    expect(end).toMatch(/class="audit-badge all-clear"[^>]*>.*?0 modeled issues<\/span>/);
    expect(end).toContain('<span class="issue-count-pill">0 modeled issues</span>');
    expect(end).toContain('<h2>Safety Audit (0 modeled issues)</h2>');
    expect(end).not.toContain('100% Safe &amp; Accessible');
  });

  it('describes the scope and threshold of the engine benchmark in the guide', () => {
    const markup = renderToStaticMarkup(<AuditGuideModal open onClose={() => {}} />);

    expect(markup).toContain('100 audit runs after warm-up on the 40 × 28-cell Gym Fair preset');
    expect(markup).toContain('median and 95th-percentile audit times below 10 ms');
    expect(markup).toContain('Browser drag and rendering times are outside the benchmark’s scope.');
    expect(markup).toContain('Confirm actual capacity and shared circuits with venue staff.');
  });
});

describe('cold-open orientation', () => {
  it('says what the tool checks and names the preset that is already open', () => {
    const markup = renderApp();

    expect(markup).toContain('<h1>ClearFloor</h1><p>Modeled wheelchair, fire-exit and outlet checks</p>');
    expect(markup).toContain('<span>Venue preset</span>');
    expect(markup).toContain('<option value="A" selected="">Gym Fair (3 Issues Demo)</option>');
    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Gym Fair (3 Issues Demo)</h2>');
    expect(markup).toMatch(/class="audit-badge has-issues"[^>]*>.*?3 modeled issues<\/span>/);
  });

  it('puts the floor plan and the findings ahead of the quick start panel', () => {
    const markup = renderApp();

    expect(markup.indexOf('<main class="workspace">')).toBeLessThan(markup.indexOf('<section class="intro-panel"'));
    expect(markup.indexOf('<h2 id="scoreboard-heading">Safety Scoreboard</h2>'))
      .toBeLessThan(markup.indexOf('<section class="intro-panel"'));
    expect(markup).toContain('<h2 id="intro-heading" tabindex="-1">Quick start</h2>');
    expect(markup).toContain('title="Show the 3-step quick start"');
  });

  it('tells the judge how to act on a finding', () => {
    const [editor, packet] = renderApp().split('<section class="print-packet"');

    expect(editor).toContain(
      '<p class="muted scoreboard-hint">Select an issue to focus that item on the plan and open the item it names in the Inspector.</p>');
    expect(editor).toContain('<button type="button" class="issue-entry" title="Select this item on the plan"');
    expect(editor.match(/<span class="issue-action-cue">Select in plan<\/span>/g)).toHaveLength(3);
    expect(packet).not.toContain('Select in plan');
    expect(packet).not.toContain('scoreboard-hint');
  });

  it('points the judge at the share and print controls and the overlay toggle', () => {
    const markup = renderApp();

    expect(markup).toContain('then use Copy Share Link or Print Packet');
    expect(markup).toContain('Turn on Wheelchair Overlay to see the modeled route');
    expect(markup).toContain('title="Copy a link that restores this layout"');
    expect(markup).toContain('title="Preview the A4 setup packet, then print or save it as a PDF"');
    expect(markup).toContain('title="Save this layout as a JSON file"');
    expect(markup).toContain('title="Open a layout from a JSON file"');
  });

  it('keeps the first-load quick start copy free of vague or conflicting wording', () => {
    const markup = renderApp();

    expect(markup).toContain('<strong>Start from a preset</strong>');
    expect(markup).toContain('Gym Fair (3 Issues Demo) is already open.');
    expect(markup).toContain('<strong>Watch the audit update</strong>');
    expect(markup).not.toContain('3 live issues');
    expect(markup).not.toContain('Watch the live audit');
    expect(markup).not.toContain('How ClearFloor works');
  });

  it('tells a judge with an empty venue what to do next', () => {
    const markup = renderApp(encodeLayoutToHash(presetC()));

    expect(markup).toContain(
      '<p class="plan-empty-state">No booths in this venue yet. Click <strong>Add Booth</strong> above to place your first booth, or choose a preset from the top menu.</p>');
    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Blank Venue</h2>');
    expect(markup).not.toContain('scoreboard-hint');
  });
});

describe('shared layouts and setup packets', () => {
  it('renders a shared venue’s current booth geometry, assignments and per-outlet loads in the packet', () => {
    const moved = moveSolid(presetA(), 'book-swap', 9, 6)!;
    const layout = reassignApplianceOutlet(moved, 'gym-kettle', 'outlet-c');
    layout.title = 'Marché & Makers #2 🛠️';
    layout.room.voltage = 120;
    layout.outlets = layout.outlets.map(outlet => outlet.id === 'outlet-c' ? { ...outlet, breakerAmps: 10 } : outlet);
    const url = new URL('https://example.test/clearfloor/');
    url.hash = encodeLayoutToHash(layout);
    const markup = renderApp(new URL(url.href).hash);
    const packet = markup.split('<section class="print-packet"')[1];

    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Marché &amp; Makers #2 🛠️</h2>');
    expect(packet).toContain('<h1>Marché &amp; Makers #2 🛠️</h1>');
    expect(packet).toContain('Room 20.0 × 14.0 m (0.5 m grid) • 120 V / 15 A default breaker');
    expect(packet).toContain('<h2>Safety Audit (0 modeled issues)</h2>');
    expect(packet).toContain('<h2 id="booth-directory-heading">Booth Directory</h2><table aria-labelledby="booth-directory-heading">');
    expect(packet).toContain('<h2 id="outlet-load-table-heading">Outlet Load Table (120 V)</h2><table aria-labelledby="outlet-load-table-heading">');
    expect(packet).toContain('<tr><td>Book &amp; Zine Swap</td><td>Info</td><td>4.5, 3.0</td><td class="nowrap">2.0 × 3.0</td><td>South</td><td>None</td></tr>');
    expect(packet).toContain('<tr><td>Hot Tea &amp; Cocoa</td><td>Food</td><td>17.0, 5.5</td><td class="nowrap">3.0 × 2.0</td><td>West</td><td>Kettle (1200 W → Outlet C)</td></tr>');
    expect(packet).toContain('<tr><td>Outlet B</td><td class="nowrap">E wall (8.0 m)</td><td>Takoyaki Griddle: Griddle (1000 W)</td><td>1000 W / 1800 W (55.6%)</td>');
    expect(packet).toContain('<tr><td>Outlet C</td><td class="nowrap">E wall (6.0 m)</td><td>Hot Tea &amp; Cocoa: Kettle (1200 W)</td><td>1200 W / 1200 W (100.0%)</td><td><span class="load-badge amber">');
    expect(packet).toContain('High load');
  });

  it('prints venue verification guidance alongside zero issues when the shared plan has no fire exits', () => {
    const layout = presetC();
    layout.doors = layout.doors.filter(door => door.kind === 'entrance');
    const packet = renderApp(encodeLayoutToHash(layout)).split('<section class="print-packet"')[1];

    expect(packet).toContain('<h2>Safety Audit (0 modeled issues)</h2>');
    expect(packet).toContain('Confirm actual exits, access routes, outlet capacity, and shared circuits with venue staff.');
  });

  it('keeps notice regions mounted with only message text and opens the audited Gym Fair fallback', () => {
    const initial = renderApp();
    expect(initial).toContain('<div class="visually-hidden" role="status"></div>');
    expect(initial).toContain('<div class="visually-hidden" role="alert"></div>');

    const markup = renderApp('#l=!!!bad');
    expect(markup).toContain('<div class="visually-hidden" role="alert">This share link could not be read. The Gym Fair is open instead.</div>');
    expect(markup).toContain('>Dismiss notice</button>');
    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Gym Fair (3 Issues Demo)</h2>');
    expect(markup).toMatch(/role="status">.*?3 modeled issues<\/span>/);
  });
});

describe('accessible floor plan and dialog entry points', () => {
  it('announces outlet and door controls in the editor while the printed plan is an image', () => {
    const markup = renderApp();
    const [editor, packet] = markup.split('<section class="print-packet"');

    expect(editor).toMatch(/<g[^>]+role="button"[^>]+tabindex="0"[^>]+aria-label="Outlet B, Wall outlet \(Overloaded\)"[^>]+aria-pressed="false"/);
    expect(editor).toMatch(/<g[^>]+role="button"[^>]+tabindex="0"[^>]+aria-label="North Fire Exit, Fire exit"[^>]+aria-pressed="false"/);
    expect(packet).toContain('role="img" aria-label="Gym Fair (3 Issues Demo) floor plan"');
    expect(packet).not.toMatch(/role="button"|tabindex=|aria-pressed=/);
  });

  it('advertises wall-aligned movement for fixtures and width shortcuts only for doors', () => {
    const [editor, packet] = renderApp().split('<section class="print-packet"');

    expect(editor).toMatch(/aria-label="North Fire Exit, Fire exit"[^>]+aria-keyshortcuts="ArrowLeft ArrowRight \[ \]"/);
    expect(editor).toMatch(/aria-label="Outlet B, Wall outlet \(Overloaded\)"[^>]+aria-keyshortcuts="ArrowUp ArrowDown"/);
    expect(editor).toContain('Select a door or outlet to move it 0.5 m along its wall with arrow keys or Inspector buttons.');
    expect(editor).toContain('With a door focused, <kbd>[</kbd> narrows and <kbd>]</kbd> widens it by 0.5 m.');
    expect(packet).not.toContain('aria-keyshortcuts');
  });

  it('keeps a polite live region for what each editor action did', () => {
    const markup = renderApp();

    expect(markup).toContain('<div class="visually-hidden" role="status"><span></span></div>');
    expect(markup).toMatch(/class="audit-badge has-issues"[^>]*>.*?3 modeled issues<\/span>/);
    expect(markup).toContain('<div class="visually-hidden" role="alert"></div>');
  });

  it('announces dialog openers and labels the audit guide with its heading', () => {
    const markup = renderApp();
    const guide = renderToStaticMarkup(<AuditGuideModal open onClose={() => {}} />);

    expect(markup).toMatch(/<button[^>]+aria-haspopup="dialog"[^>]*>Print Packet<\/button>/);
    expect(markup).toMatch(/<button[^>]+aria-haspopup="dialog"[^>]*>How audits work<\/button>/);
    expect(guide).toContain('role="dialog" aria-modal="true" aria-labelledby="audit-guide-title"');
    expect(guide).toContain('<h2 id="audit-guide-title">How the audits work</h2>');
  });
});
describe('editor plan labelling and history controls', () => {
  it('labels the interactive plan and exposes each solid’s category, severity and supported shortcuts', () => {
    const [editor, packet] = renderApp().split('<section class="print-packet"');

    expect(editor).toMatch(/<svg[^>]+role="group"[^>]+aria-label="Interactive floor plan"/);
    expect(editor).toMatch(/aria-label="Robotics Club, Tech\/Demo \(Modeled error\)"[^>]+aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Delete Backspace R"/);
    expect(editor).toContain('aria-label="Book &amp; Zine Swap, Info (Modeled warning)"');
    expect(editor).toMatch(/aria-label="Bleacher Stack, Obstacle[^"]*"[^>]+aria-keyshortcuts="ArrowUp ArrowDown ArrowLeft ArrowRight Delete Backspace"/);
    expect(editor).not.toContain('inert');
    expect(packet).not.toContain('aria-keyshortcuts');
  });

  it('uses the same distinct category patterns in both floor plans and their legend swatches', () => {
    const [editor, packet] = renderApp().split('<section class="print-packet"');
    const patternIds = new Set<string>();

    for (const view of [editor, packet]) {
      const textures = [...view.matchAll(/<g class="solid ([\w-]+)[^>]*>[\s\S]*?<rect class="solid-texture"[^>]+fill="url\(#([^)]+)\)"/g)];
      const patterns = [...view.matchAll(/<pattern id="([^"]+)" class="([^"]+)"[^>]*>([^]*?)<\/pattern>/g)];
      expect(new Set(textures.map(([, style]) => style))).toEqual(new Set(['food', 'tech', 'info', 'stage', 'quiet', 'obstacle']));
      const drawings = new Set<string>();
      for (const style of ['food', 'tech', 'info', 'stage', 'quiet', 'obstacle']) {
        const id = textures.find(([, solidStyle]) => solidStyle === style)?.[2];
        const drawing = patterns.find(([, patternId, patternStyle]) => patternId === id && patternStyle === style)?.[3];
        const legend = patterns.find(([, patternId, patternStyle]) => patternId !== id && patternStyle === style);
        expect(drawing).toBeTruthy();
        expect(legend?.[3]).toBe(drawing);
        expect(view).toContain(`fill="url(#${legend?.[1]})"`);
        drawings.add(drawing!);
        patternIds.add(id!);
        patternIds.add(legend![1]);
      }
      expect(drawings.size).toBe(6);
    }
    expect(patternIds.size).toBe(24);
  });

  it('keeps undo and redo disabled until the history has steps', () => {
    const markup = renderApp();

    expect(markup).toContain('<button type="button" disabled="" title="Undo (Ctrl/Cmd+Z)">Undo</button>');
    expect(markup).toContain('<button type="button" disabled="" title="Redo (Ctrl/Cmd+Shift+Z or Ctrl+Y)">Redo</button>');
  });

  it('shows a shared venue with an unknown preset as an imported venue', () => {
    const imported = { ...presetC(), presetId: 'X', title: 'Imported Venue' };
    const markup = renderApp(encodeLayoutToHash(imported));

    expect(markup).toContain('<option value="X" selected="">Imported venue</option>');
    expect(markup).toContain('<h2 id="plan-heading" tabindex="-1">Imported Venue</h2>');
  });
});

describe('print packet data', () => {
  it('prints empty-state rows for a venue without booths or outlets', () => {
    const blankPacket = renderApp(encodeLayoutToHash(presetC())).split('<section class="print-packet"')[1];

    expect(blankPacket).toContain('<tr><td colSpan="6">No booths in this venue.</td></tr>');
    expect(blankPacket).toContain('<tr><td>Outlet West</td><td class="nowrap">W wall (5.0 m)</td><td>Unused</td><td>0 W / 1500 W (0.0%)</td>');

    const noOutlets = { ...presetC(), outlets: [] };
    const noOutletPacket = renderApp(encodeLayoutToHash(noOutlets)).split('<section class="print-packet"')[1];
    expect(noOutletPacket).toContain('<tr><td colSpan="5">No outlets in this venue.</td></tr>');
  });
});

describe('audit guide accuracy', () => {
  it('describes the pinch rule the way the engine applies it', () => {
    const guide = renderToStaticMarkup(<AuditGuideModal open onClose={() => {}} />);
    expect(guide).toContain('the aisle stays open on both sides of that gap');
    expect(guide).not.toContain('both ends of that gap');
  });

  it('describes the same number of modeled checks as the engine runs', () => {
    const guide = renderToStaticMarkup(<AuditGuideModal open onClose={() => {}} />);

    expect(ruleCodes).toHaveLength(6);
    expect(guide).toContain('ClearFloor runs six modeled checks locally in your browser as the layout changes.');
  });
});

describe('print packet completeness for a venue manager', () => {
  it('prints the doors and fixed fixtures the venue has to find on site', () => {
    const packet = renderApp().split('<section class="print-packet"')[1];

    expect(packet).toContain('<h2 id="fixture-table-heading">Doors and Fixed Fixtures</h2>');
    expect(packet).toContain('<td>Main Entrance</td><td>Door</td><td>S wall (9.0 m)</td><td class="nowrap">1.5 m wide</td>');
    expect(packet).toContain('<td>North Fire Exit</td><td>Door</td><td>N wall (8.0 m)</td>');
    expect(packet).toContain('<td>Bleacher Stack</td><td>Fixed fixture</td><td>0.0, 5.0 m</td><td class="nowrap">3.0 × 1.0 m</td>');
  });

  it('prints an unticked venue sign-off checklist with one box per item', () => {
    const packet = renderApp().split('<section class="print-packet"')[1];

    expect(packet).toContain('<h2 id="venue-checklist-heading">Venue Sign-off Checklist</h2>');
    expect(packet).toContain('ClearFloor models the layout only.');
    expect(packet.match(/class="check-box"/g)).toHaveLength(venueChecklist.length);
    expect(packet).toContain('Confirmed by (name)');
    for (const item of venueChecklist) expect(packet).toContain(item.label);
  });

  it('prints the model assumptions and the limits of the checks', () => {
    const packet = renderApp().split('<section class="print-packet"')[1];

    expect(packet).toContain('<h2 id="assumptions-heading">Model Assumptions and Limits</h2>');
    expect(packet).toContain('What the model assumes');
    expect(packet).toContain('What this packet does not establish');
    expect(packet).toContain('This packet is a planning aid. It is not a code-compliance check, a permit, or a safety sign-off.');
    expect(packet).toContain('The floor is a 0.5 m grid');
  });

  it('dates the packet and makes no safety sign-off claim', () => {
    const packet = renderApp().split('<section class="print-packet"')[1];

    expect(packet).toMatch(/Generated \d{4}-\d{2}-\d{2}/);
    expect(packet).not.toContain('100% Safe');
    expect(packet).not.toContain('safety certified');
    expect(packet).not.toContain('code-compliant');
  });
});

describe('refused-action notices', () => {
  it('tags each refused action so the editor can clear it once that action succeeds', () => {
    // A refusal that stays on screen after the action later succeeds would contradict
    // the plan, so every refusal carries the kind of the action that raised it.
    expect(roomResizeNotice('Cannot shrink below 20.0 m x 14.0 m.').warningKind).toBe('room-size');
    expect(rotateBlockedNotice().warningKind).toBe('rotate-blocked');
    expect(noSpaceNotice('booth').warningKind).toBe('no-space');
  });

  it('shows the reader the reason for each refusal', () => {
    expect(roomResizeNotice('Cannot shrink below 20.0 m x 14.0 m.').message)
      .toBe('Cannot shrink below 20.0 m x 14.0 m.');
    expect(rotateBlockedNotice().message).toBe('Move the booth into open space before rotating it.');
    expect(noSpaceNotice('booth').message).toBe('There is no open space for another booth.');
    expect(noSpaceNotice('obstacle').message).toBe('There is no open space for another obstacle.');
  });

  it('marks every refusal as a warning, so it is announced as one', () => {
    expect(roomResizeNotice('x').warning).toBe(true);
    expect(rotateBlockedNotice().warning).toBe(true);
    expect(noSpaceNotice('booth').warning).toBe(true);
  });
});
