# ClearFloor

**A browser-only event floor-plan safety planner for student councils, school clubs, and local community groups.**

[Try ClearFloor Live](https://yamatro.github.io/clearfloor/) · [Source Code](https://github.com/YamaTro/clearfloor)

---

## The Problem

Student councils, school clubs, and volunteer community groups usually plan cultural festivals, science fairs, and weekend markets in slide decks or on paper. Without venue-engineering tools, the same preventable issues recur on event day:

- **Accessibility bottlenecks** — aisles narrow below wheelchair and stroller clearance, or dead-end around pillars.
- **Fire-exit obstructions** — tables or storage creep into emergency-exit clear zones.
- **Tripped breakers & trip hazards** — high-wattage food or demo appliances share a single 15 A wall circuit, or extension cords cut across busy walkways.
- **Sensory conflicts** — loud stages sit right next to quiet or sensory-friendly spaces.

## What ClearFloor Does

ClearFloor turns a room into a discrete **0.5 m × 0.5 m interactive SVG grid** and runs **six live safety and accessibility audits** on every drag, rotation, or electrical reassignment — completely in the browser with no account, no server, and zero external network requests.

When a layout is ready, organizers can copy a self-contained share link, export/import JSON, or print a structured A4 Setup Packet (scaled floor plan, safety audit checklist, booth directory, and outlet load table) for teachers, staff, and custodians.

## Features Mapped to the Six Safety Audits

| Editor Feature | Audit Check | How It Works |
| --- | --- | --- |
| **Wheelchair Overlay** & live booth badges | **1. Wheelchair Reachability (`UNREACHABLE_BOOTH`)** | Models a wheelchair as a **3 × 3 cell (1.5 × 1.5 m)** solid-free footprint. Breadth-First Search (BFS) starts from every clear 3 × 3 footprint fully inside an entrance clear zone and steps 1 cell at a time in 4 directions. Each booth passes when at least 2 cells immediately outside its front edge (or 1 cell if its front edge is 1 cell wide) are reached. |
| **Drag-snap editor** & hatched warning markers | **2. Pinch Points (`PINCH_POINT`)** | Flags pairs of non-touching booths or obstacles whose projections overlap along one axis with an open **1-cell (0.5 m) or 2-cell (1.0 m)** gap and open cells at both ends. Flush neighbors (0 m gap) and dead ends are ignored; contiguous cells per pair produce one warning. |
| **Hatched exit zones** & click-to-inspect issues | **3. Fire-Exit Clear Zones (`EXIT_BLOCKED`)** | Reserves a **1.5 m deep (3-cell)** clear zone directly inside each fire exit across its doorway width. Raises an error if any solid occupies the zone or if no BFS-reachable 3 × 3 wheelchair footprint fits inside it. |
| **Electrical Inspector**, voltage/breaker controls & colorblind-safe load bars | **4. Breaker Load (`BREAKER_OVERLOAD`)** | Sums assigned appliance watts per wall outlet against `voltage × breaker amps` (default 100 V × 15 A = 1,500 W; switchable to 120 V or 230 V). Bands: **≤ 80% OK (green)**, **> 80% to 100% High load (amber)**, **> 100% Overloaded (red error)**. |
| **Per-booth & per-outlet** reassignment dropdowns | **5. Cord Walkway Crossings (`CORD_CROSSING`)** | Traces a straight line for each powered appliance from its booth center to its assigned wall outlet midpoint using exact segment-to-cell intersection. Raises one warning if the cord crosses any open, BFS-reachable floor cell. |
| **Booth category tags** (`Stage/Loud`, `Quiet/Sensory`, `Food`, `Tech/Demo`, `Info`) | **6. Acoustic Separation (`ACOUSTIC_CONFLICT`)** | Measures shortest edge-to-edge Euclidean distance between every `Stage/Loud` booth and every `Quiet/Sensory` booth. Pairs closer than **4.0 m** (8 cells) trigger a warning; 4.0 m and above pass. |

Additional workflow features:
- **In-app "How the audits work" dialog** explaining the 0.5 m grid model and all six checks in plain English.
- **Full keyboard editing & undo/redo** (up to 50 steps): arrow keys nudge by 0.5 m, `R` rotates 90°, `Delete`/`Backspace` removes, `Ctrl/Cmd+Z` undoes, `Ctrl/Cmd+Shift+Z` or `Ctrl/Cmd+Y` redoes, `Esc` deselects or closes dialogs.
- **Color-vision-safe indicators**: pattern fills, icons (`✓`, `△`, `!`), and explicit text labels accompany every color cue.
- **Zero-server sharing & A4 Print Packet**: base64url hash links (`#l=...`), JSON export/import with schema v1 validation, and an on-screen A4 print preview.
- **Device support note**: desktop screens offer full drag-and-drop and keyboard editing; on mobile and smaller screens, button-controlled zoom levels (100% / 150% / 200% / 300%) with scroll panning improve tap and drag precision alongside viewing, preset exploration, inspection, sharing, and printing.

## Preset Walkthrough: Gym Fair (3 Issues → 0 in Two Moves)

ClearFloor includes three built-in presets: **Gym Fair (3 Issues Demo)**, **Community Market Hall** (demonstrates the 4.0 m loud/quiet acoustic rule), and **Blank Venue**.

On load, **Gym Fair** opens with **3 deterministic safety issues**:
1. **Booth is unreachable** — `Robotics Club` sits behind a 0.5 m choke point.
2. **Narrow aisle** — 0.5 m gap between `Bleacher Stack` and `Book & Zine Swap`.
3. **Breaker overloaded** — `Outlet B` draws 2,200 W / 1,500 W (146.7%) from `Hot Tea & Cocoa` (Kettle 1,200 W) and `Takoyaki Griddle` (Griddle 1,000 W).

**Fix in two moves:**
1. **Widen the aisle (3 → 1 issues):** Toggle **Wheelchair Overlay** to see the green BFS reach stop at the 0.5 m gap. Drag **Book & Zine Swap** two cells (1.0 m) east (or select it and press `→` twice). The aisle widens to 1.5 m, the BFS floods into the Robotics Club alcove, and both accessibility issues clear immediately.
2. **Balance the circuit (1 → 0 issues):** Select **Hot Tea & Cocoa** (or click **Outlet B** directly on the map or the **Breaker overloaded** issue in the Safety Scoreboard) and reassign **Kettle (1,200 W)** from **Outlet B** to **Outlet C**. Outlet B drops to 1,000 W (66.7%, OK) and Outlet C sits at 1,200 W (80.0%, the top of the green band). The header and scoreboard report **0 modeled issues**.

## Architecture

ClearFloor is a static React + TypeScript + Vite single-page app with zero backend and zero third-party UI or runtime network dependencies:

- **`src/lib/` (Pure TypeScript engine, unit-tested with Vitest):**
  - `types.ts` — `schemaVersion: 1` layout model, room/entity interfaces, and audit result types.
  - `audit.ts` — pure deterministic audit engine (`auditLayout`, `canPlace`, `doorClearZone`, `outletPoint`, `loadBand`). The Vitest benchmark times 100 `auditLayout` calls after warm-up on the 40 × 28-cell Gym Fair preset and checks that the median and p95 are below 10 ms.
  - `state.ts` — schema validation (`validateLayout`), base64url `#l=...` hash serialization (with 32 KB safety cap), JSON export/import, placement/rotation/room-resize guards, and immutable 50-step undo/redo history reducer.
  - `presets.ts` — factory functions for Gym Fair, Community Market Hall, and Blank Venue.
  - `ux.ts` — keyboard shortcut resolver, zoom level stepping/clamping, door/outlet accessibility labels, non-color status labels, and plain-English fix hints.
- **`src/FloorPlan.tsx`:** crisp, scalable SVG renderer for the 0.5 m grid, wheelchair reach overlay, hatched exit/warning/error zones, booths, obstacles, doors, and wall outlets — with map-clickable and keyboard-focusable booths, obstacles, doors, and outlets in the interactive editor (shared in read-only mode with the A4 print packet).
- **`src/App.tsx` & `src/styles.css`:** workspace layout, button-controlled floor-plan zoom (100%–300%) with scroll panning, Inspector (selected booth, obstacle, door, or wall outlet directly from the map or Scoreboard alerts, plus room settings), Safety Scoreboard, "How the audits work" accessible dialog, URL-hash restore (`load` + `hashchange`), and `@media print` A4 packet formatting.

Model scope: booths and obstacles are axis-aligned rectangles on the 0.5 m grid, power cords are evaluated along straight lines, and acoustic distance assumes an open hall without wall attenuation.

## Run Locally

Requires Node.js 20+.

```sh
npm install
npm run dev
npm test
npm run build
```

- `npm run dev` starts the local Vite dev server under `/clearfloor/`.
- `npm test` runs the Vitest suite in a single worker. It covers all six audit rules, presets, serialization, edge cases, the engine benchmark, UX helpers, and rendered audit results.
- `npm run build` runs `tsc --noEmit` and outputs the static bundle to `dist/`.

## Build Period

Solo entry by Kazuma Okamura, built during Cosmo Hacks 2026 (Dec 19, 2026 – Jan 18, 2027), Middle & High School division.

## AI Disclosure

AI tools were used as follows: Muse (planning and verification), Neon / Gemini 4 Neon High via Antigravity CLI (idea selection, pre-build audit/review, build-period improvement/review passes, and Remotion demo-video production/review), Codex CLI (implementation during the build period), and AI text-to-speech (`Helio` voice) for demo-video narration (verified with local `faster-whisper` ASR and MiniMax M3.1 Flash visual QA). All algorithms (3 × 3 clearance-masked BFS, pinch-point detection, fire-exit zone checks, breaker-load aggregation, segment-to-cell cord crossing, acoustic distance, computed fix hints, and URL-hash serialization) were reviewed and are understood by the entrant, who can explain the code and design decisions.

## License

ClearFloor is available under the [MIT License](LICENSE).
