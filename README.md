# ClearFloor

**A browser-based floor plan editor with modeled safety and access checks for student councils, school clubs, and local community groups.**

[Try ClearFloor Live](https://yamatro.github.io/clearfloor/) · [Source Code](https://github.com/YamaTro/clearfloor) · [Demo Video v2 (2:22)](https://youtu.be/dwUAxYFKMPU)

---

## The Problem

When a club lays out a school fair, it can check where tables narrow a wheelchair route, which objects sit in modeled fire-exit zones, and where appliances or loud booths may need to move. ClearFloor gives organizers a plan they can review with the people setting up the venue.

## What ClearFloor Does

ClearFloor represents a room on a **0.5 m × 0.5 m interactive SVG grid** and reruns **six modeled checks** as the layout changes, including valid drag previews, rotations, fixture moves, door width changes, and appliance reassignments. GitHub Pages serves the static app. Editing and auditing run in the browser without an account, a backend, or third-party runtime requests.

Organizers can capture a layout snapshot in a share link when the encoded payload fits the 32,768-character limit, export or import JSON, or print an A4 Setup Packet with a floor plan and room dimensions, audit findings, a booth directory, and an outlet load table. The link carries the whole layout in its fragment — the venue title, every booth, obstacle, door, outlet, and appliance name, the room size and voltage, the breaker ratings, and the assigned wattages — so anyone who has the link can read all of it. The fragment is not sent to the server, but it is part of the URL, so treat a share link as the document it carries. Send a new snapshot after editing. The decoder requires canonical base64url and validates the decoded layout before restoring it.

## Features Mapped to the Six Safety Audits

| Editor Feature | Audit Check | How It Works |
| --- | --- | --- |
| **Wheelchair Overlay** & booth issue indicators | **1. Wheelchair Reachability (`UNREACHABLE_BOOTH`)** | Models a wheelchair as a clear **3 × 3 cell (1.5 × 1.5 m)** footprint. Breadth-first search (BFS) starts from every clear footprint fully inside an entrance zone and steps one cell at a time in four directions. A booth passes when at least two cells immediately outside its front edge (one for a one-cell front) are covered by visited footprints. |
| **Drag-snap editor** & hatched warning cells | **2. Pinch Points (`PINCH_POINT`)** | Flags facing booths or obstacles whose spans overlap along one axis, with a clear **1-cell (0.5 m) or 2-cell (1.0 m)** gap and at least one open cell at each end. Each qualifying pair produces one warning. |
| **Hatched exit zones** & selectable issues | **3. Fire-Exit Clear Zones (`EXIT_BLOCKED`)** | Checks the interior zone across the doorway width, normally **1.5 m deep (3 cells)**. Raises an error if any solid occupies the zone or if no complete 3 × 3 footprint reachable from an entrance fits inside it. If the zone is free of solids and the opening is narrower than the modeled footprint, the finding reports the actual width and suggests widening it. |
| **Outlet Inspector**, room voltage and default breaker controls, and labeled load bars | **4. Breaker Load (`BREAKER_OVERLOAD`)** | Sums assigned appliance watts per outlet against `room voltage × breaker amps`, using a per-outlet rating from the layout when present. Presets start at 100 V × 15 A = 1,500 W per outlet, with 120 V and 230 V also available. **≤ 80%** is green (OK), **> 80% through 100%** is amber (High load), and **> 100%** is red and adds an overload finding. |
| **Per-booth & per-outlet** reassignment dropdowns | **5. Cord Walkway Crossings (`CORD_CROSSING`)** | Traces a straight segment from each assigned appliance's booth center to its wall outlet midpoint. Segment clipping flags one warning per appliance when the cord crosses the interior of any cell covered by the reach mask. |
| **Booth category tags** (`Stage/Loud`, `Quiet/Sensory`, `Food`, `Tech/Demo`, `Info`) | **6. Acoustic Separation (`ACOUSTIC_CONFLICT`)** | Measures the shortest edge-to-edge Euclidean distance for each `Stage/Loud` and `Quiet/Sensory` pair. Pairs closer than **4.0 m** trigger a warning. |

- The in-app **How the audits work** dialog explains the grid and all six checks. Selecting a finding focuses that item on the plan, opens it in the Inspector, and shows a plain-English fix hint; the aisle hint checks its proposed destination against the editor’s placement rule for the current layout. A fix hint names the entrance only when no 1.5 m route can start from it, so a doorway that still works is never blamed for a finding it did not cause, and a blocked fire exit names that entrance rather than a path that cannot exist.
- Select an existing door or outlet on the plan and move it 0.5 m at a time along its wall. Use the wall-aligned arrow keys on the focused marker or the direction buttons in the Inspector. For a door, use **Narrow by 0.5 m** or **Widen by 0.5 m** in the Inspector, or press `[` or `]` on the focused marker. The starting edge stays fixed. The minimum door width is 0.5 m. Moves and widening must stay within wall limits and avoid other fixtures. A clear fire exit narrower than 1.5 m raises a modeled finding. Accepted edits update the audit, support undo and redo, and are included in share links and JSON exports. Use JSON to add or remove fixtures or change their walls.
- Add or drag booths and obstacles and rotate booths. JSON also supports custom booth and obstacle dimensions, appliance wattages, and per-outlet ratings. Imports use the editor’s room bounds of **8.0–30.0 m** in width and **6.0–20.0 m** in depth. Resizing also depends on whether existing items fit. Imported appliance wattage must be **0–100,000 W** and breaker ratings **1–1,000 A**, so every accepted layout has a finite modeled load percentage. An imported layout may hold up to **500 booths, 500 obstacles, 200 doors, 500 outlets, and 2,000 appliances**, imported names and labels are capped at **120 characters**, and a picked file over **2 MiB** is refused before the editor reads it.
- Tab to a floor plan marker and press Enter or Space to select it. With a booth or obstacle focused, arrow keys move it by 0.5 m and `Delete` or `Backspace` removes it. `R` rotates a focused booth by 90°. `Ctrl/Cmd+Z` undoes, `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y` redoes, and `Esc` deselects or closes a dialog. The editor keeps up to 50 undo snapshots. A notice explains a refused room resize, rotation, fixture move, door width change or addition. A successful edit of the same kind clears the notice. A polite live region reports results such as keyboard moves, width changes, refusals, rotations, additions, deletions, and appliance reassignments. Automated checks cover this feedback. A screen-reader session remains pending.
- The map uses patterns for booth categories, door zones, modeled reach, and issue cells. The Safety Scoreboard pairs load and issue states with text and symbols.
- Copy a share link or use schema v1 JSON export and import. The A4 Setup Packet Preview opens the browser print dialog through **Print / Save PDF**. The printed packet carries the scaled plan and legend, the modeled findings with their fix hints, the booth directory, door and fixed-fixture locations, the outlet load table, an unticked venue sign-off checklist for the checks ClearFloor cannot make, and the model's assumptions and limits. The December 24 Gym Fair print check produced three A4 pages.
- Zoom buttons step through 100%, 150%, 200%, and 300%. Scroll the enlarged map to pan, or Tab to the map’s scroll area and use arrow keys. Chromium checks on December 20 and 21, 2026, against an earlier build, covered the overlay toggle, zoom, outlet selection, and a booth drag, with touch emulation at 390 × 844 in the mobile runs. A December 23, 2026 headless Chromium run against the production build of commit `59f0cfd`, served locally from the production bundle, repeated the Gym Fair 3 → 1 → 0 walkthrough, restored the edited layout from a share link in a new tab, fell back to Gym Fair with a warning on a malformed link, recorded three same-origin requests and zero third-party requests, and printed the packet as three A4 pages. A December 24, 2026 headless Chromium run against an intermediate local production build of commit `57b57b7` (not the deployed build) verified first-screen visibility, share restoration, malformed-link handling, and print output. The first screen showed the plan, the three modeled findings and their fix hints at 1440 × 1020; a 3,567-character share payload (3,570 including the `#l=` prefix) restored the edited layout in a new tab with the header badge reading `0 modeled issues` and outlet loads of 24.3%, 66.7%, 80.0% and 30.0%; a deliberately corrupted payload was refused with the notice "This share link could not be read. The Gym Fair is open instead."; and the print packet rendered as three A4 pages.
- **Deployment state.** The December 24, 2026 GitHub Pages deployment includes same-wall moves for existing doors and outlets, door width changes in 0.5 m steps, the audit guide’s cord example and a shared entrance check for unreachable-booth hints in each issue list. Pages can lag behind changes to the source.

## Preset Walkthrough: Gym Fair (3 Modeled Issues → 0 in Two Edits)

ClearFloor includes three built-in presets: **Gym Fair (3 Issues Demo)**, **Community Market Hall** (demonstrates the 4.0 m loud/quiet acoustic rule), and **Blank Venue**. Each preset opens with a pinned set of modeled findings:

| Preset | Modeled issues at startup |
| --- | --- |
| Gym Fair (3 Issues Demo) | 3 — one unreachable booth, one narrow aisle, one overloaded breaker |
| Community Market Hall | 1 — the loud/quiet separation warning |
| Blank Venue | 0 — an empty 15 × 10 m room with two doors and two outlets |

**Gym Fair** opens with **three modeled issues** when you start without a share link.

1. **Booth is unreachable** — `Robotics Club` sits behind a 0.5 m choke point.
2. **Narrow aisle** — 0.5 m gap between `Bleacher Stack` and `Book & Zine Swap`.
3. **Breaker overloaded** — `Outlet B` has 2,200 W assigned against 1,500 W of modeled capacity (146.7%) from `Hot Tea & Cocoa` (Kettle 1,200 W) and `Takoyaki Griddle` (Griddle 1,000 W).

Two edits clear all three modeled findings.

1. **Widen the aisle (3 → 1 modeled issues).** Toggle **Wheelchair Overlay** to see where reach stops at the 0.5 m gap. Drag **Book & Zine Swap** two cells (1.0 m) east or Tab to it and press `→` twice. The first nudge leaves all three findings. At two cells, the gap widens to 1.5 m, the modeled route reaches Robotics Club’s front and both access findings clear.
2. **Reassign the kettle (1 → 0 modeled issues).** Select **Hot Tea & Cocoa**, **Outlet B**, or the **Breaker overloaded** issue in the Safety Scoreboard. Reassign **Kettle (1200 W)** from **Outlet B** to **Outlet C**. Outlet B drops to 1,000 W (66.7%, OK) and Outlet C reaches 1,200 W (80.0%, the top of the green band). The header, Scoreboard, and print packet report **0 modeled issues**.

**Community Market Hall** opens with **one modeled issue**: `Acoustic Folk Stage` and `Sensory-Friendly Lounge` are **2.0 m** apart, under the 4.0 m loud/quiet threshold. Move the lounge **four cells (2.0 m) west and three cells (1.5 m) south** — to grid position x 16, y 3 — and the warning clears with no other finding. A straight four-cell move west meets the 4.0 m rule on its own, but it parks the booth inside the `North Fire Exit` clear zone and raises a separate `EXIT_BLOCKED` error, so the exit zone has to stay clear.

**Blank Venue** starts with **zero modeled issues**: a 15 × 10 m room, two doors, two outlets, and no booths or appliances.

A generic floor planner can show booth positions, and a separate spreadsheet can total assigned watts. With those tools used separately, an organizer has to recheck cord crossings when an aisle changes. ClearFloor uses the same reachable floor cells for the wheelchair overlay and the cord check. In a Gym Fair test variant with Outlet A at north-wall offset 6 (four cells east of its preset position), moving Book & Zine Swap 1.0 m east opens the approach to Robotics Club and adds two modeled cord warnings with both cord endpoints and the outlet loads fixed. Moving the booth back clears both cord warnings.

The linked **v2** demo shows an earlier build. The narration and on-screen text overstate the safety and access results and the speed of the audit. The two edits leave **0 modeled issues** in Gym Fair, the result shown by the old safety badge. The 80% figure marks the top of the modeled green load band. The 10 ms figure is the target for the median and 95th percentile of 100 Gym Fair engine runs after warm-up. Venue staff still need to verify access, exits and electrical safety. A local **v3** export replaces that narration for segments 4, 6 and 7 and updates the captions, slides and the closing issue badge, but it still uses the earlier build's app captures, where the header badge reads "3 Safety Issues Found" and the print-preview shot shows the old guide line, and one tagline overlay is clipped by a status pill. It has not been reviewed end to end with sound and it is not published. Playback review and the upload decision are pending.

## Architecture

ClearFloor is a static React 19, TypeScript, and Vite single-page app. React and React DOM are its runtime package dependencies.

- **`src/lib/`** contains the TypeScript audit, layout, and editor logic tested with Vitest.
  - `types.ts` — `schemaVersion: 1` layout model, room/entity interfaces, and audit result types.
  - `audit.ts` — pure deterministic audit engine (`auditLayout`, `canPlace`, `doorClearZone`, `outletPoint`, `loadBand`, `formatLoadPercent`, `isReachable`). The reach result is a row-major byte grid rather than a set of string keys, so a drag preview does not allocate one string per cell. The Vitest benchmark times 100 `auditLayout` calls after warm-up on the 40 × 28-cell Gym Fair preset and checks that the median and p95 are below 10 ms.
  - `state.ts` — schema validation (`validateLayout`) with item-count and string-length bounds, a separate file-size check before reading an import, UTF-8 JSON as base64url with up to 32,768 encoded characters after `#l=`, JSON export/import, placement/rotation/room-resize guards, and an immutable history reducer with a 50-snapshot undo limit.
  - `presets.ts` — factory functions for Gym Fair, Community Market Hall, and Blank Venue.
  - `ux.ts` — keyboard shortcut resolver, zoom level stepping/clamping, door/outlet accessibility labels, non-color status labels, dialog Tab wrapping, plain-English fix hints, and live-region feedback for editor actions.
  - `packet.ts` — the printed packet's data model: the venue sign-off checklist, the model assumptions and limits, and the door and fixed-fixture rows.
- **`src/FloorPlan.tsx`** renders the SVG grid, overlay, hatched zones, booths, obstacles, doors, and outlets. Entities are selectable by pointer or keyboard in the editor, and the A4 packet uses the same renderer in read-only mode.
- **`src/App.tsx` and `src/styles.css`** provide the editor, zoom and scroll panning, Inspector, Safety Scoreboard, audit guide dialog, share restoration at startup and on `hashchange`, and A4 print formatting. The packet is memoized and rendered from the committed layout, so a live drag preview does not re-render the hidden second copy of the plan. Both dialogs wrap Tab and Shift+Tab at their edges, and the editor is marked `inert` while a dialog is open. If the clipboard is unavailable, the app displays the link for manual copying. For larger layouts, use JSON export and import within the file and schema limits. The first-load order puts the floor plan and the Safety Scoreboard above the Quick start panel. The toolbar’s Quick start button brings the panel into view, and the panel’s Dismiss button closes it.

The model uses axis-aligned rectangles, a fixed wheelchair footprint, straight cord paths, and distance as a proxy for acoustic separation. **0 modeled issues** describes the findings for the entered layout. An omitted exit has no zone to check. The outlet rule evaluates each outlet separately and adds a finding only above modeled capacity, so an amber load can appear alongside zero findings. Review actual clearances, exit routes, cord routes, shared circuits, outlet capacity, and sound conditions with venue staff before setup.

## Privacy and Security

ClearFloor has no account, no backend, and no analytics. The source and production bundle show how the app handles layouts and network requests.

- **No third-party requests.** The app has no API calls, service worker, or third-party assets. The production bundle references only same-origin files; the only absolute URLs left in it are XML namespace identifiers and the `react.dev` link inside React's error-message text, and neither is requested. Fonts are system fonts, the favicon is an empty `data:` URI, and the stylesheet is bundled with the app. The December 23 headless Chromium run on the local build of `59f0cfd` recorded three same-origin requests and zero third-party requests.
- **Layout processing stays in the browser.** The app does not upload layouts. Its only browser storage is the `localStorage` flag `clearfloor.introDismissed`, set to `1` on dismissal and removed when Quick start is reopened. There is no session storage, cookie, IndexedDB, or cache storage use.
- **Content Security Policy.** `index.html` limits scripts and styles to the same origin, allows same-origin and data URL images, blocks objects, base URLs, and form submissions, and restricts connections via `connect-src 'self'`.
- **A share link carries the whole plan.** The `#l=` fragment holds the layout as base64url-encoded JSON: the venue title, every booth, obstacle, door, outlet, and appliance name, the room size and voltage, the breaker ratings, and the assigned wattages. The fragment is not sent to the server, but it is part of the URL, so anyone who has the link can read all of it.
- **Imported JSON is validated before it is used.** Schema v1 requires a room within the size limits, a voltage of 100, 120 or 230 V and electrical values within the stated bounds. The importer rejects overlapping solids and overlapping door openings. An imported outlet may already sit inside an opening. The editor checks fixture collisions when moving or widening. Item names, labels, and the venue title are capped at 120 characters. Preset and item IDs are capped at 64 characters. A share link is decoded as base64url, checked for canonical form and valid UTF-8, and then put through the same validation. An invalid layout fragment opens Gym Fair with a dismissible warning on startup. In an open tab, an invalid fragment change keeps the current layout and shows a warning.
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
- `npm test` runs 323 Vitest cases across twelve files in a single worker (`src/App.test.tsx` 31, `src/App.import.test.tsx` 16, `src/lib/audit.test.ts` 47, `src/lib/audit-geometry.test.ts` 45, `src/lib/import-fuzz.test.ts` 41, `src/lib/presets.test.ts` 11, `src/lib/state.test.ts` 44, `src/lib/state-integrity.test.ts` 24, `src/lib/packet.test.ts` 9, `src/lib/ux.test.ts` 45, `src/mobile-touch.test.tsx` 4, `src/mobile-css.test.mjs` 6). It covers all six audit rules, the audit engine's geometry edge cases (aisle gap widths, booth front edges and rotations, boundary-touching placements, entrance route starts and exit widths, degenerate room sizes), the preset walkthroughs, fixture move and door width validation and history, serialization, share-payload edge cases, malformed share-link and JSON-import fuzzing, the engine benchmark, the print packet contents, UX helpers, the live-region feedback, the phone touch guard and hit areas, and rendered audit results.
- `npm run bench` reports median and p95 audit timings for all three presets and two 80-booth synthetic halls. It also times accepted and refused booth moves from grid input through audit and fix hints in Node, plus a separate static SVG markup probe. Across three before-and-after run pairs on a shared VM, the accepted-move probe in the dense hall with an aisle went from 12.42 ms median / 43.43 ms p95 to 1.10 ms median / 1.87 ms p95 after batches of fix hints began sharing one entrance check. Browser event dispatch, React DOM updates, layout and paint are outside these measurements.
- `npm run build` runs `tsc --noEmit` and outputs the static bundle to `dist/`.

## Build Period

Solo entry by **Kazuma Okamura** in the **Middle & High School** division. Built during the Cosmo Hacks 2026 build period (**Dec 19, 2026 – Jan 18, 2027**).

## AI Disclosure

Muse assisted with planning and verification. Neon / Gemini 4 Neon High via Antigravity CLI assisted with idea selection, pre-build review, build-period improvements and reviews, and Remotion demo production and review. Codex CLI assisted with implementation, testing, and submission draft revisions during the build period. The linked v2 demo uses AI text-to-speech with the `Helio` voice. The local v3 export uses new Helio takes for segments 4, 6 and 7. Local `faster-whisper` transcribed the narration for audio review. Codex CLI assisted with the v3 caption and slide edits and the local export. MiniMax M3.1 Flash assisted with visual QA of v1 and with the privacy, security, and dependency review, and direct frame review checked v2, which reused the narration. MiniMax M3.1 Flash also assisted with onboarding, import robustness, keyboard accessibility, small-viewport and touch checks, and submission reviews. This work included the onboarding reorder, import bounds and fuzz tests, live-region feedback, phone touch fixes, refused-action notices, fire-exit clear-zone corrections, entrance-route hints, a fix for refused edits, and submission wording. The entrant reports reviewing and understanding the footprint BFS, pinch-point and exit-zone checks, outlet-load calculation, cord intersection, acoustic distance, fix hints, and URL serialization. The entrant also reports being able to explain the code and design decisions.

## License

ClearFloor is available under the [MIT License](LICENSE).
