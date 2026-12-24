# ClearFloor

**A browser-based floor plan editor with modeled safety and access checks for student councils, school clubs, and local community groups.**

[Try ClearFloor Live](https://yamatro.github.io/clearfloor/) · [Source Code](https://github.com/YamaTro/clearfloor) · [Demo Video (2:22)](https://youtu.be/dwUAxYFKMPU)

---

## The Problem

When a club lays out a school fair, it can check where tables narrow a wheelchair route, which objects sit in modeled fire-exit zones, and where appliances or loud booths may need to move. ClearFloor gives organizers a plan they can review with the people setting up the venue.

## What ClearFloor Does

ClearFloor represents a room on a **0.5 m × 0.5 m interactive SVG grid** and reruns **six modeled checks** as the layout changes, including valid drag previews, rotations, and appliance reassignments. GitHub Pages serves the static app. Editing and auditing run in the browser without an account, a backend, or third-party runtime requests.

Organizers can capture a layout snapshot in a share link, export or import JSON, or print an A4 Setup Packet with a floor plan and room dimensions, audit findings, a booth directory, and an outlet load table. The link carries the whole layout in its fragment — the venue title, every booth, obstacle, door, outlet, and appliance name, the room size and voltage, the breaker ratings, and the assigned wattages — so anyone who has the link can read all of it. The fragment is not sent to the server, but it is part of the URL, so treat a share link as the document it carries. Send a new snapshot after editing. A payload that is not the canonical base64url form of its bytes is rejected, so one layout has exactly one valid link, and a payload that fails layout validation is refused rather than restored.

## Features Mapped to the Six Safety Audits

| Editor Feature | Audit Check | How It Works |
| --- | --- | --- |
| **Wheelchair Overlay** & booth issue indicators | **1. Wheelchair Reachability (`UNREACHABLE_BOOTH`)** | Models a wheelchair as a clear **3 × 3 cell (1.5 × 1.5 m)** footprint. Breadth-first search (BFS) starts from every clear footprint fully inside an entrance zone and steps one cell at a time in four directions. A booth passes when at least two cells immediately outside its front edge (one for a one-cell front) are covered by visited footprints. |
| **Drag-snap editor** & hatched warning cells | **2. Pinch Points (`PINCH_POINT`)** | Flags facing booths or obstacles whose spans overlap along one axis, with an open **1-cell (0.5 m) or 2-cell (1.0 m)** gap whose aisle stays open on both sides. Each qualifying pair produces one warning. |
| **Hatched exit zones** & selectable issues | **3. Fire-Exit Clear Zones (`EXIT_BLOCKED`)** | Checks the interior zone across the doorway width, normally **1.5 m deep (3 cells)**. Raises an error if any solid occupies the zone or if no complete 3 × 3 footprint reachable from an entrance fits inside it. An exit whose own opening is narrower than the modeled footprint is reported as **too narrow**, with its actual width and a hint to widen it. |
| **Outlet Inspector**, room voltage and default breaker controls, and labeled load bars | **4. Breaker Load (`BREAKER_OVERLOAD`)** | Sums assigned appliance watts per outlet against `room voltage × breaker amps`, using a per-outlet rating from the layout when present. Presets start at 100 V × 15 A = 1,500 W per outlet, with 120 V and 230 V also available. **≤ 80%** is green (OK), **> 80% through 100%** is amber (High load), and **> 100%** is red and adds an overload finding. |
| **Per-booth & per-outlet** reassignment dropdowns | **5. Cord Walkway Crossings (`CORD_CROSSING`)** | Traces a straight segment from each assigned appliance's booth center to its wall outlet midpoint. Segment clipping flags one warning per appliance when the cord crosses the interior of any cell covered by the reach mask. |
| **Booth category tags** (`Stage/Loud`, `Quiet/Sensory`, `Food`, `Tech/Demo`, `Info`) | **6. Acoustic Separation (`ACOUSTIC_CONFLICT`)** | Measures the shortest edge-to-edge Euclidean distance for each `Stage/Loud` and `Quiet/Sensory` pair. Pairs closer than **4.0 m** trigger a warning. |

- The in-app **How the audits work** dialog explains the grid and all six checks. Selecting a finding focuses that item on the plan, opens it in the Inspector, and shows a plain-English fix hint; the aisle hint validates its proposed destination with the same placement rule the editor uses, so it never promises a move the editor would reject.
- Add or drag booths and obstacles, rotate booths, and inspect doors and outlets from presets or schema-validated JSON. JSON also supports custom dimensions, appliance wattages, and per-outlet ratings. An imported room must be between **8.0 × 6.0 m** and **30.0 × 20.0 m**, the range the room controls allow, so every accepted layout stays resizable. Imported appliance wattage must be **0–100,000 W** and breaker ratings **1–1,000 A**, so every accepted layout has a finite modeled load percentage. An imported layout may hold up to **500 booths, 500 obstacles, 200 doors, 500 outlets, and 2,000 appliances**, imported names and labels are capped at **120 characters**, and a picked file over **2 MB** is refused before it is read, so an oversized file cannot stall the editor.
- Tab to a floor plan marker and press Enter or Space to select it. With a booth or obstacle focused, arrow keys move it by 0.5 m and `Delete` or `Backspace` removes it. `R` rotates a focused booth by 90°. `Ctrl/Cmd+Z` undoes, `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y` redoes, and `Esc` deselects or closes a dialog. The editor keeps up to 50 undo snapshots. A refused action — a room resize, a rotation, or an add with no free space — explains itself in a notice, and that notice clears once the same action succeeds. Every edit is also spoken back in a polite live region: the new position and facing after a move, the new facing after a rotation, what was added or deleted, and why a refused move did nothing, so the plan can be driven without seeing it.
- The map uses patterns for booth categories, door zones, modeled reach, and issue cells. The Safety Scoreboard pairs load and issue states with text and symbols.
- Copy a share link or use schema v1 JSON export and import. The A4 Setup Packet Preview opens the browser print dialog through **Print / Save PDF**. The printed packet carries the scaled plan and legend, the modeled findings with their fix hints, the booth directory, door and fixed-fixture locations, the outlet load table, an unticked venue sign-off checklist for the checks ClearFloor cannot make, and the model's assumptions and limits. The current packet prints as three A4 pages.
- Zoom buttons step through 100%, 150%, 200%, and 300%. Scroll the enlarged map to pan, or Tab to the map’s scroll area and use arrow keys. Chromium checks on December 20 and 21, 2026, against an earlier build, covered the overlay toggle, zoom, outlet selection, and a booth drag, with touch emulation at 390 × 844 in the mobile runs. A December 23, 2026 headless Chromium run against the production build of commit `59f0cfd`, served locally from the production bundle, repeated the Gym Fair 3 → 1 → 0 walkthrough, restored the edited layout from a share link in a new tab, fell back to Gym Fair with a warning on a malformed link, recorded three same-origin requests and zero third-party requests, and printed the packet as three A4 pages. A December 24, 2026 headless Chromium run against a fresh production build of the local `main` branch repeated the same checks: the first screen showed the plan, the three modeled findings and their fix hints at 1440 × 1020; a 3,570-character share payload restored the edited layout in a new tab with the header badge reading `0 modeled issues` and outlet loads of 24.3%, 66.7%, 80.0% and 30.0%; a deliberately corrupted payload was refused with the notice "This share link could not be read. The Gym Fair is open instead."; and the print packet rendered as three A4 pages.
- **Deployment state.** The public repository's `main` branch, the `gh-pages` branch behind `https://yamatro.github.io/clearfloor/` and the live app itself all serve commit `d50db14`. The local `main` branch is **ahead of `origin/main` and is not pushed**, so the live app is an earlier build than this README describes. What the live app does not have yet: the refused-action notice clears itself once the refused action succeeds; the audit engine's exit-clear-zone corrections of December 24, 2026 — an exit whose clear zone runs past the room wall no longer reports a solid that is not there, the reported cells stay inside the plan, and a room too shallow for the 3-cell clear zone is named as such; an unreachable-booth fix hint that names the entrance when the modeled route cannot start from it, instead of suggesting an aisle that cannot open the route; and a refused edit that leaves the plan in place — an edit whose update returns nothing no longer leaves the editor without a layout to draw, an edit that changes nothing no longer puts a step on the undo stack, and an arrow-key nudge steps from the item's current place. A fresh production build of `d50db14` reproduced the deployed bundle byte for byte when it was deployed (`assets/index-CBZp5AMj.js`, SHA-256 `950b5ab5…`, with an identical `index.html`), so the live app, the public repository and the source at that commit are the same build.

## Preset Walkthrough: Gym Fair (3 Issues → 0 in Two Moves)

ClearFloor includes three built-in presets: **Gym Fair (3 Issues Demo)**, **Community Market Hall** (demonstrates the 4.0 m loud/quiet acoustic rule), and **Blank Venue**. Each preset opens with a pinned set of modeled findings:

| Preset | Modeled issues at startup |
| --- | --- |
| Gym Fair (3 Issues Demo) | 3 — one unreachable booth, one narrow aisle, one overloaded breaker |
| Community Market Hall | 1 — the loud/quiet separation warning |
| Blank Venue | 0 — an empty 15 × 10 m room with two doors and two outlets |

**Gym Fair** is the default layout and opens with **three modeled issues**.

1. **Booth is unreachable** — `Robotics Club` sits behind a 0.5 m choke point.
2. **Narrow aisle** — 0.5 m gap between `Bleacher Stack` and `Book & Zine Swap`.
3. **Breaker overloaded** — `Outlet B` has 2,200 W assigned against 1,500 W of modeled capacity (146.7%) from `Hot Tea & Cocoa` (Kettle 1,200 W) and `Takoyaki Griddle` (Griddle 1,000 W).

Two edits clear all three modeled findings.

1. **Widen the aisle (3 → 1 modeled issues).** Toggle **Wheelchair Overlay** to see where reach stops at the 0.5 m gap. Drag **Book & Zine Swap** two cells (1.0 m) east or Tab to it and press `→` twice. The aisle widens to 1.5 m, reach extends to Robotics Club's front, and both findings clear.
2. **Reassign the kettle (1 → 0 modeled issues).** Select **Hot Tea & Cocoa**, **Outlet B**, or the **Breaker overloaded** issue in the Safety Scoreboard. Reassign **Kettle (1,200 W)** from **Outlet B** to **Outlet C**. Outlet B drops to 1,000 W (66.7%, OK) and Outlet C reaches 1,200 W (80.0%, the top of the green band). The header, Scoreboard, and print packet report **0 modeled issues**.

**Community Market Hall** opens with **one modeled issue**: `Acoustic Folk Stage` and `Sensory-Friendly Lounge` are **2.0 m** apart, under the 4.0 m loud/quiet threshold. Move the lounge **four cells (2.0 m) west and three cells (1.5 m) south** — to grid position x 16, y 3 — and the warning clears with no other finding. A straight four-cell move west meets the 4.0 m rule on its own, but it parks the booth inside the `North Fire Exit` clear zone and raises a separate `EXIT_BLOCKED` error, so the exit zone has to stay clear.

**Blank Venue** starts with **zero modeled issues**: a 15 × 10 m room, two doors, two outlets, and no booths or appliances.

The demo shows an earlier build. Its closing audit badge corresponds to **0 modeled issues** in the current app. The 80% figure is the top of the modeled outlet load’s green band, and the timing figure refers to the single-preset engine benchmark below.

## Architecture

ClearFloor is a static React 19, TypeScript, and Vite single-page app. React and React DOM are its runtime package dependencies.

- **`src/lib/`** contains the TypeScript audit, layout, and editor logic tested with Vitest.
  - `types.ts` — `schemaVersion: 1` layout model, room/entity interfaces, and audit result types.
  - `audit.ts` — pure deterministic audit engine (`auditLayout`, `canPlace`, `doorClearZone`, `outletPoint`, `loadBand`, `formatLoadPercent`, `isReachable`). The reach result is a row-major byte grid rather than a set of string keys, so a drag preview does not allocate one string per cell. The Vitest benchmark times 100 `auditLayout` calls after warm-up on the 40 × 28-cell Gym Fair preset and checks that the median and p95 are below 10 ms.
  - `state.ts` — schema validation (`validateLayout`) with the item-count, string-length, and file-size bounds an imported layout has to meet, UTF-8 JSON as base64url with up to 32,768 encoded characters after `#l=`, JSON export/import, placement/rotation/room-resize guards, and an immutable history reducer with a 50-snapshot undo limit.
  - `presets.ts` — factory functions for Gym Fair, Community Market Hall, and Blank Venue.
  - `ux.ts` — keyboard shortcut resolver, zoom level stepping/clamping, door/outlet accessibility labels, non-color status labels, dialog Tab wrapping, plain-English fix hints, and the spoken feedback the editor announces after each action.
  - `packet.ts` — the printed packet's data model: the venue sign-off checklist, the model assumptions and limits, and the door and fixed-fixture rows.
- **`src/FloorPlan.tsx`** renders the SVG grid, overlay, hatched zones, booths, obstacles, doors, and outlets. Entities are selectable by pointer or keyboard in the editor, and the A4 packet uses the same renderer in read-only mode.
- **`src/App.tsx` and `src/styles.css`** provide the editor, zoom and scroll panning, Inspector, Safety Scoreboard, audit guide dialog, share restoration at startup and on `hashchange`, and A4 print formatting. The packet is memoized and rendered from the committed layout, so a live drag preview does not re-render the hidden second copy of the plan. Both dialogs wrap Tab and Shift+Tab at their edges, the editor is marked `inert` while a dialog is open, and a polite live region announces every editor result so a keyboard or screen-reader user hears what each action did. If the clipboard is unavailable, the app displays the link for manual copying. For larger layouts, export a JSON file. The first-load order puts the floor plan and the Safety Scoreboard above the Quick start panel, so the findings are the first thing on screen at any viewport; the toolbar's Quick start button brings the panel into view, and the panel's own Dismiss button closes it.

The model uses axis-aligned rectangles, a fixed wheelchair footprint, straight cord paths, and distance as a proxy for acoustic separation. **0 modeled issues** describes the findings for the entered layout. An omitted exit has no zone to check. The outlet rule evaluates each outlet separately and adds a finding only above modeled capacity, so an amber load can appear alongside zero findings. Review actual clearances, exit routes, cord routes, shared circuits, outlet capacity, and sound conditions with venue staff before setup.

## Privacy and Security

ClearFloor has no account, no backend, and no analytics. Every statement below was checked against the source and the production bundle.

- **No network request at runtime.** There is no `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, or beacon call, no service worker, and no third-party asset. The production bundle references only same-origin files; the only absolute URLs left in it are XML namespace identifiers and the `react.dev` link inside React's error-message text, and neither is requested. Fonts are system fonts, the favicon is an empty `data:` URI, and the stylesheet is bundled with the app. A headless Chromium run against the production build recorded three same-origin requests and zero third-party requests.
- **Nothing leaves the browser.** A layout is never uploaded. The only browser storage the app writes is one `localStorage` flag, `clearfloor.introDismissed`, set to `1` when the Quick start panel is dismissed. There is no session storage, cookie, IndexedDB, or cache storage use.
- **A Content Security Policy enforces that.** `index.html` sets a policy that allows only same-origin scripts, styles, and images, blocks `object`, `base`, and form submission, and allows connections only to the page's own origin, so a third-party fetch, beacon, or socket cannot be added without relaxing the policy first.
- **A share link carries the whole plan.** The `#l=` fragment holds the layout as base64url-encoded JSON: the venue title, every booth, obstacle, door, outlet, and appliance name, the room size and voltage, the breaker ratings, and the assigned wattages. The fragment is not sent to the server, but it is part of the URL, so anyone who has the link can read all of it.
- **Imported JSON is validated before it is used.** A layout is accepted only if it matches schema version 1, its room size and voltage are in range, its electrical values are in range, no two items overlap, and every string it carries is short enough to draw: item names and the venue title are at most 120 characters, and the preset id and every item id are at most 64. A share link is decoded as base64url, checked for canonical form and valid UTF-8, and then put through the same validation, so a malformed link opens the demo venue with a dismissible notice instead of a broken plan.
- **Untrusted text is never markup.** Imported names are rendered as React text children, so they are escaped rather than parsed as HTML or SVG markup. The app contains no `dangerouslySetInnerHTML`, no `innerHTML`, no `eval`, and no `new Function`.

## Run Locally

Verified with Node.js 24.22.1 and npm 10.9.4.

```sh
npm install
npm run dev
npm test
npm run bench
npm run build
```

- `npm run dev` starts the local Vite dev server under `/clearfloor/`.
- `npm test` runs 295 Vitest cases across twelve files in a single worker (`src/App.test.tsx` 30, `src/App.import.test.tsx` 16, `src/lib/audit.test.ts` 47, `src/lib/audit-geometry.test.ts` 43, `src/lib/import-fuzz.test.ts` 41, `src/lib/presets.test.ts` 10, `src/lib/state.test.ts` 44, `src/lib/state-integrity.test.ts` 6, `src/lib/packet.test.ts` 9, `src/lib/ux.test.ts` 39, `src/mobile-touch.test.tsx` 4, `src/mobile-css.test.mjs` 6). It covers all six audit rules, the audit engine's geometry edge cases (aisle gap widths, booth front edges and rotations, boundary-touching placements, entrance and exit widths, degenerate room sizes), the preset walkthroughs, serialization, share-payload edge cases, malformed share-link and JSON-import fuzzing, the engine benchmark, the print packet contents, UX helpers, the spoken editor feedback, the phone touch guard and hit areas, and rendered audit results.
- `npm run bench` prints the local audit-engine and floor-plan render timings, including a dense-hall layout, so the editor's hot paths can be re-measured after a change. One production-mode probe measured a 0.26 ms median and a 1.12 ms p95 for `auditLayout` on the Gym Fair preset, and a 0.62 ms median and a 1.20 ms p95 on a 60 × 40 cell stress layout with 80 booths; a December 24 rerun measured 0.17 ms and 1.81 ms for the preset and 0.64 ms and 1.33 ms for the stress layout, so the exact figures move with the machine and its load.
- `npm run build` runs `tsc --noEmit` and outputs the static bundle to `dist/`.

## Build Period

Solo entry by **Kazuma Okamura** in the **Middle & High School** division. Built during the Cosmo Hacks 2026 build period (**Dec 19, 2026 – Jan 18, 2027**).

## AI Disclosure

Muse assisted with planning and verification. Neon / Gemini 4 Neon High via Antigravity CLI assisted with idea selection, pre-build review, build-period improvements and reviews, and Remotion demo production and review. Codex CLI assisted with implementation, testing, and submission draft revisions during the build period. The demo uses AI text-to-speech with the `Helio` voice. Local `faster-whisper` transcribed the narration for audio review. MiniMax M3.1 Flash assisted with visual QA of v1 and with the privacy, security, and dependency review, and direct frame review checked v2, which reused the narration. The same model later ran the build-period onboarding, import-robustness, keyboard-accessibility, small-viewport and touch, submission-claim, closing-sweep and pre-submission review passes, whose findings became the onboarding reorder, the import bounds and the fuzz tests, the spoken editor results, the phone touch fixes, the refused-action notice fix, the fire-exit clear-zone corrections, the entrance-route hint and the refused-edit fix, and the corrected submission text. The entrant reports reviewing and understanding the footprint BFS, pinch-point and exit-zone checks, outlet-load calculation, cord intersection, acoustic distance, fix hints, and URL serialization. The entrant also reports being able to explain the code and design decisions.

## License

ClearFloor is available under the [MIT License](LICENSE).
