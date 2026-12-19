# ClearFloor — Demo Video Script (2:30)

- **Target Runtime:** 2 minutes 30 seconds (within the required 2–3 minute window)
- **Language:** English (with matching captions)
- **Division Requirement:** State **"Middle & High School"** clearly within the first 10 seconds (spoken and on-screen caption).
- **Live URL:** `https://yamatro.github.io/clearfloor/`

---

## Pre-Recording Checklist

- Open `https://yamatro.github.io/clearfloor/` in a clean desktop browser window (1920 × 1080 or 1280 × 720, 100% zoom).
- Dismiss the Quick Start banner if needed (or leave closed so the full floor plan and Safety Scoreboard fit above the fold).
- Confirm **Gym Fair (3 Issues Demo)** is loaded with the badge showing **`! 3 Safety Issues Found`** and **Wheelchair Overlay** initially OFF.
- Keep a second empty browser tab ready for the Share Link restore demonstration.

---

## Timestamped Script & On-Screen Action Cues

### 0:00 – 0:15 | Opening, Division & Problem Statement

- **On-screen action:** Start on the ClearFloor window showing **Gym Fair (3 Issues Demo)** with the header badge **`3 Safety Issues Found`** visible. Display a brief opening title overlay: *ClearFloor — Middle & High School Division*.
- **Narration:**
  > "Hi, I'm entering the **Middle & High School** division, and this is **ClearFloor** — a browser-only event floor-plan safety planner. When student councils and local community groups lay out fairs on paper or in slides, simple layout mistakes lead to wheelchair bottlenecks, blocked fire exits, and tripped electrical breakers."

### 0:15 – 0:38 | Meet the Live Safety Scoreboard (Gym Fair: 3 Issues)

- **On-screen action:** Hover smoothly over the **Safety Scoreboard** on the right, highlighting the three active issues (`Booth is unreachable` for Robotics Club, `Narrow aisle` between Bleacher Stack and Book & Zine Swap, and `Breaker overloaded` on Outlet B at 2,200 W / 1,500 W) and the hatched warning/error overlays on the SVG floor plan.
- **Narration:**
  > "ClearFloor models the room on a discrete 0.5-meter grid and runs six live safety audits every time you move a booth or change an outlet. Here in our **Gym Fair** preset, ClearFloor immediately spots three real problems: Robotics Club is unreachable, there's a 0.5-meter pinch point beside the bleachers, and Outlet B is overloaded at 2,200 watts on a 1,500-watt circuit."

### 0:38 – 1:08 | Accessibility Moment — Wheelchair BFS & Fixing the Pinch Point (3 → 1 Issues)

- **On-screen action:**
  1. Click **Wheelchair Overlay** in the toolbar. Point cursor at the green dotted reachable region stopping abruptly at the 0.5 m gap between **Bleacher Stack** and **Book & Zine Swap**, leaving the **Robotics Club** alcove unshaded.
  2. Drag **Book & Zine Swap** two grid squares (1.0 m) east (from column 7 to column 9) — or click the **Narrow aisle** issue and tap the Right Arrow key twice.
  3. Pause 1–2 seconds as the green BFS overlay floods through the newly opened 1.5 m aisle into **Robotics Club**'s front edge, and the badge drops from **`3 Safety Issues Found`** to **`1 Safety Issue Found`**.
- **Narration:**
  > "Let's fix accessibility first. Turning on the **Wheelchair Overlay** runs a 3-by-3-cell — 1.5-meter — breadth-first search from the main entrance. You can see the green path stop right at the half-meter squeeze by Book & Zine Swap, cutting off Robotics Club. When I slide Book & Zine Swap just one meter east, the aisle widens to 1.5 meters, the wheelchair path floods straight into Robotics Club, and both accessibility issues vanish."

### 1:08 – 1:35 | Electrical Moment — Balancing Breaker Loads (1 → 0 Issues)

- **On-screen action:**
  1. Scroll or gesture to **Electrical Circuits (100 V)** in the Safety Scoreboard showing **Outlet B** in red (`! Overloaded — 2200 W / 1500 W (146.7%)`).
  2. Click the **Breaker overloaded** issue in the Scoreboard (which selects **Outlet B** in the Inspector showing both connected appliances) — or click **Hot Tea & Cocoa** directly on the floor plan.
  3. Change **Kettle (1,200 W)** from **Outlet B** to **Outlet C** using the dropdown.
  4. Pause as **Outlet B** drops to `1000 W / 1500 W (66.7%) ✓ OK`, **Outlet C** rises to `1200 W / 1500 W (80.0%) ✓ OK`, and the top header badge flips to green **`✓ 100% Safe & Accessible`**.
- **Narration:**
  > "Next, electrical safety. Both Hot Tea & Cocoa and Takoyaki Griddle are plugged into Outlet B, pulling 2,200 watts — 147% of a 15-amp breaker. Clicking the alert lets me reassign the 1,200-watt kettle to nearby Outlet C. Outlet B drops to 67 percent, Outlet C sits right at the 80 percent safe limit, and our floor plan flips to **100% Safe & Accessible** — from three issues to zero in two moves."

### 1:35 – 1:58 | Zero-Server Share Link & A4 Printable Setup Packet

- **On-screen action:**
  1. Click **Copy Share Link** in the toolbar (confirmation banner: `Share link copied.`).
  2. Switch to the fresh browser tab, paste the URL (`https://yamatro.github.io/clearfloor/#l=...`), and press Enter. Show the exact fixed **100% Safe & Accessible** layout restore immediately.
  3. Click **Print Packet** to open the **A4 Setup Packet Preview** and scroll smoothly down through the scaled floor plan, Safety Audit summary, Booth Directory, and Outlet Load Table. Click **Close Preview**.
- **Narration:**
  > "Because ClearFloor runs 100 percent in the browser with no login or backend, clicking **Copy Share Link** packs the entire layout into the URL hash. Paste it into a brand-new tab, and any club officer sees the exact same fixed layout. One click on **Print Packet** builds an A4 handout with the scaled map, safety checklist, booth directory, and outlet load table ready for teachers and custodians."

### 1:58 – 2:18 | Under the Hood & Honest AI Disclosure

- **On-screen action:**
  1. Click **How the audits work** in the toolbar (or Safety Scoreboard) to open the accessible modal dialog. Briefly scroll past the cards showing the 0.5 m grid model, 3×3 BFS, pinch points, fire-exit zones, breaker load bands, cord walkway crossings, and 4.0 m loud/quiet separation. Close the dialog.
  2. *(Optional 2-second flash)* Switch the Venue preset dropdown to **Community Market Hall** to show the 4.0 m loud/quiet acoustic check in action.
- **Narration:**
  > "Under the hood, ClearFloor is built with React, TypeScript, Vite, and a pure unit-tested audit engine in `src/lib` — running a full gym audit in under 10 milliseconds, with every rule explained right inside the app. I built ClearFloor during the Cosmo Hacks 2026 build window with disclosed AI assistance for planning, code review, and implementation, and reviewed all algorithms myself."

### 2:18 – 2:30 | Closing Impact Line

- **On-screen action:** Return to the green **`✓ 100% Safe & Accessible`** Gym Fair layout with **Wheelchair Overlay** active. Display closing card with app URL (`yamatro.github.io/clearfloor`) and project name (`ClearFloor`).
- **Narration:**
  > "ClearFloor helps schools and local communities turn any gym or hall into a venue that is welcoming for wheelchair and stroller users, clear at every fire exit, and safe on every circuit — before a single table is carried in. Thank you for watching!"
