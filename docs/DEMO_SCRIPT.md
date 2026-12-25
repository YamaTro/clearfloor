# ClearFloor — Demo Video Script (published cut, 2:22)

- **Published runtime:** 2 minutes 22 seconds (`142.272 s`, `1280×720`, `30 fps`) — inside the required 2:00–3:00 window
- **Language:** English (with matching captions)
- **Division Requirement:** **"Middle & High School"** is spoken at 0.3 s and shown on the opening title card (0.13 s–3.5 s), and repeated on the closing card.
- **Live URL:** `https://yamatro.github.io/clearfloor/`
- **Published link:** `https://youtu.be/dwUAxYFKMPU`

> **Build shown in the footage.** The published cut was rendered from browser captures of an **earlier build** (captured 2026-12-20). Three on-screen labels therefore differ from the current app:
>
> | In the footage | In the current app |
> | --- | --- |
> | Header badge `! 3 Safety Issues Found`, then `✓ 100% Safe & Accessible` | `! 3 modeled issues`, then `✓ 0 modeled issues` |
> | Scoreboard section `Electrical Circuits (100 V)` | `Outlet Loads (100 V)` |
> | Opening card subtitle `Accessible & Safe Event Floor Planner` | Page title `ClearFloor — Event Floor Planner: Wheelchair, Fire-Exit & Outlet Checks` |
>
> The findings themselves are unchanged: the same three Gym Fair findings, the same two edits, and the same zero-findings result. The current app reports **modeled** issues; the video's `100% Safe & Accessible` badge corresponds to **0 modeled issues**.

---

## Recording Checklist (as published)

- Open `https://yamatro.github.io/clearfloor/` in a clean desktop browser window (1280 × 720, 100% zoom).
- The Quick Start panel now sits below the floor plan and Safety Scoreboard, so both fit above the fold without dismissing anything. Use the toolbar's **Quick start** button if you want the three-step orientation in the shot.
- Confirm **Gym Fair (3 Issues Demo)** is loaded and **Wheelchair Overlay** initially OFF. The published cut recorded the header badge as **`! 3 Safety Issues Found`**; the current app shows **`! 3 modeled issues`** (see the label table above).
- Captures used in the cut: `browser_check/01-desktop-1280x720-initial.png`, `02-desktop-fullpage-initial.png`, `03-desktop-wheelchair-overlay.png`, `04-desktop-after-drag-1issue.png`, `05-desktop-after-outlet-fix-0issues.png`, `06-desktop-sharelink-restored.png`, `07-desktop-print-preview.png`, `15-pdf-page-1.png`.
- Keep a second empty browser tab ready for the Share Link restore demonstration.

---

## Timestamped Script & On-Screen Action Cues

### 0:00 – 0:15 | Opening, Division & Problem Statement

- **On-screen action:** ClearFloor title card over the Gym Fair capture — `ClearFloor`, `Middle & High School Division`, `Accessible & Safe Event Floor Planner`. The card holds to 3.5 s and fades; the Gym Fair capture then sits under slow zoom.
- **Narration:**
  > "Hi, I'm entering the **Middle & High School** division, and this is **ClearFloor** — a browser-only event floor-plan safety planner. Paper and slide layouts often create wheelchair bottlenecks, blocked fire exits, and overloaded breakers."

### 0:15 – 0:37 | Meet the Live Safety Scoreboard (Gym Fair: 3 Issues)

- **On-screen action:** Slow pan down the full-page capture to the Safety Scoreboard, showing the three active issues (`Booth is unreachable` for Robotics Club, `Narrow aisle` between Bleacher Stack and Book & Zine Swap, and `Breaker overloaded` on Outlet B at 2,200 W / 1,500 W) and the `Electrical Circuits (100 V)` section.
- **Narration:**
  > "ClearFloor models the room on a 0.5-meter grid and runs six live safety audits as you edit. In this **Gym Fair** preset, it spots three problems: Robotics Club is unreachable, there's a half-meter pinch point by the bleachers, and Outlet B draws 2,200 watts on a 1,500-watt circuit."

### 0:37 – 1:00 | Accessibility Moment — Wheelchair BFS & Fixing the Pinch Point (3 → 1 Issues)

- **On-screen action:**
  1. The Wheelchair Overlay capture fills the frame, zoomed toward the left side — the green dotted reachable region stops at the 0.5 m gap between **Bleacher Stack** and **Book & Zine Swap**, leaving the **Robotics Club** alcove unshaded.
  2. Crossfade at 49.8 s to the post-drag capture, with a status chip `3 issues → 1 issue`.
- **Narration:**
  > "Turning on the **Wheelchair Overlay** runs a 3×3-cell, 1.5-meter breadth-first search from the entrance. The green path stops at the squeeze by **Book & Zine Swap**, cutting off Robotics Club. Slide that booth one meter east, the aisle widens to 1.5 meters, the path floods in, and both accessibility issues vanish."
  >
  > *Footage note: in the published cut the post-drag capture was taken with the overlay switched off, so the re-flooded green shading is narrated but not visible in that shot. In the current app, moving **Book & Zine Swap** two cells east widens the aisle to 1.5 m and the reach overlay does extend to Robotics Club's front edge.*

### 1:00 – 1:24 | Electrical Moment — Balancing Breaker Loads (1 → 0 Issues)

- **On-screen action:**
  1. The post-drag capture is framed toward the right side of the scoreboard — the breaker error on **Outlet B** (`! Overloaded`, 2,200 W / 1,500 W, 146.7%) and the `Electrical Circuits (100 V)` section.
  2. Crossfade at 72.0 s to the 0-issue capture, with a status chip `1 issue → 0 issues`.
- **Narration:**
  > "Next, electrical safety. **Hot Tea & Cocoa** and **Takoyaki Griddle** pull 2,200 watts from Outlet B — 147% of a 15-amp breaker. Reassign the 1,200-watt kettle to Outlet C: B drops to 67%, C sits at the 80% safe limit, and the plan flips to 100% Safe & Accessible."
  >
  > *Scope note: `80%` is the top of the green band for **modeled** outlet load (≤ 80% of the modeled capacity of 100 V × 15 A = 1,500 W). `100% Safe & Accessible` corresponds to **0 modeled issues** in the current app. Outlets on one physical breaker still need a combined check by venue staff.*

### 1:24 – 1:46 | Zero-Server Share Link & A4 Printable Setup Packet

- **On-screen action:**
  1. The restored-layout capture with a status chip `Share link = whole layout in the URL`.
  2. The A4 Setup Packet Preview capture.
  3. Page 1 of the printed A4 packet (`15-pdf-page-1.png`) shown centred on a dark background for the last ~25% of the scene.
- **Narration:**
  > "ClearFloor runs entirely in the browser, with no login or backend. **Copy Share Link** packs the whole layout into the URL hash, so any club officer opening it sees the exact fixed layout. **Print Packet** builds an A4 handout with the map, safety checklist, booth directory, and outlet loads for teachers and custodians."
  >
  > *Footage note: the restore and the packet are shown as captures of the same restored layout, not as a live paste and a live print dialog. Both actions were exercised separately in the browser check on 2026-12-20: pasting the link into a new tab, and pasting it into an already-open tab, each restored the fixed layout (`Loaded shared layout: Gym Fair (3 Issues Demo).`).*

### 1:46 – 2:07 | Under the Hood & Honest AI Disclosure

- **On-screen action:** Designed `Under the hood` card on the dark teal app background, with staggered info blocks: `React + TypeScript + Vite`, `Pure, unit-tested audit engine`, `Full gym audit in under 10 ms`, `Every rule explained in the app`, and the closing line `Built during Cosmo Hacks 2026 with disclosed AI assistance — all algorithms reviewed by the author.`
- **Narration:**
  > "Under the hood: React, TypeScript, Vite, and a pure, unit-tested audit engine that checks a full gym in under 10 milliseconds, with every rule explained in the app. I built ClearFloor during the Cosmo Hacks 2026 with disclosed AI assistance, and reviewed all algorithms myself."
  >
  > *Scope note: `under 10 milliseconds` refers to the automated benchmark — 100 warmed-up calls to the pure audit function on the 40 × 28-cell Gym Fair preset, with the median and the 95th percentile required to stay under 10 ms. Browser drag time, paint time, and larger layouts are outside that measurement.*

### 2:07 – 2:22 | Closing Impact Line

- **On-screen action:** The restored-layout capture under a slow zoom-out, then the closing card from 139.1 s: `ClearFloor`, `yamatro.github.io/clearfloor`, `Middle & High School Division`, held to the end.
- **Narration:**
  > "ClearFloor helps schools and communities make any gym welcoming for wheelchair and stroller users, with clear fire exits and safe circuits, before a single table is carried in. Thank you for watching!"
  >
  > *Scope note: the closing line describes the modeled checks. Confirm actual clearances, exit routes, cord routing, outlet ratings, shared circuits, and sound conditions at the venue.*

---

## What the published cut does not show

- The **re-flooded green overlay after the booth move** — the post-drag capture was taken with the overlay off.
- A **live** share-link paste or a live print dialog — the segment uses captures of the restored layout.
- The **Community Market Hall** acoustic preset and the in-app audit guide dialog — scene 6 is a designed card instead.


## Reproducing the walkthrough in the current app

1. Open the live app; **Gym Fair (3 Issues Demo)** loads with `3 modeled issues`.
2. Toggle **Wheelchair Overlay** and watch the reach stop at the 0.5 m gap.
3. Select **Book & Zine Swap** and press `→` twice (or drag it two cells east) — the aisle widens to 1.5 m, reach reaches Robotics Club's front, and the count drops to `1 modeled issue`.
4. Select **Hot Tea & Cocoa**, then set **Kettle (1,200 W)** to **Outlet C** — Outlet B falls to 1,000 W (66.7%) and Outlet C reaches 1,200 W (80.0%), and the header, Safety Scoreboard, and print packet report `0 modeled issues`.
5. **Copy Share Link** and open it in a new tab to confirm the snapshot restores.
