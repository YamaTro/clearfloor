# ClearFloor

ClearFloor is a browser-only floor-plan designer for student and community fairs. Arrange booths on a half-meter grid and see how each edit affects wheelchair routes, fire-exit access, electrical loads, and quiet spaces.

[Open ClearFloor](https://yamatro.github.io/clearfloor/)

## Features

- Drag booths and obstacles on the SVG floor plan. Rotate booths, edit names and categories, and undo or redo changes.
- Check the live Safety Scoreboard, visualize wheelchair reach, and reassign appliances across outlets in the Inspector.
- Start from one of two sample venues or a blank floor. In Gym Fair, move Book & Zine Swap two cells east and switch the Hot Tea & Cocoa kettle to Outlet C. The score goes from three issues to zero.
- Share a self-contained URL, exchange JSON files, or print a packet with the audit, booth directory, and circuit loads. The app requires no account and makes no API or analytics requests.

## How the audit works

| Check | Method |
| --- | --- |
| Wheelchair reachability | Each position represents the top-left corner of a 3 × 3 footprint, equivalent to 1.5 × 1.5 m. A position passes when all nine cells are in bounds and clear. Breadth-first search starts with every passing footprint that intersects an entrance clear zone and moves one cell at a time in four directions. The overlay covers the union of visited footprints. Each booth needs two reachable cells immediately outside its front edge, or one if its front edge is only one cell wide. |
| Pinch points | Two solid rectangles can form one pinch if their projections overlap along one axis and their gap on the other axis is 0.5 m or 1 m. Both ends must have an open cell. |
| Fire exits | A fire exit has a clear zone extending 1.5 m into the room across its opening. An occupied zone or a zone with no intersecting reachable footprint raises an error. |
| Breaker load | The app adds assigned appliance watts and compares the total with voltage × breaker amps. Up to 80% is green, above 80% through 100% is amber, and above 100% is red and raises an error. |
| Cord crossings | The app samples the straight line from the booth center to the outlet at intervals of at most 0.05 cells. A cord raises one warning if any sample falls in an open, reachable cell. |
| Acoustic proximity | The app measures the shortest Euclidean distance between the edges of a loud booth and a quiet booth. Distances below 4 m raise a warning. |

The scoreboard reports the outcome of these six layout checks. It represents each booth and obstacle as a rectangle and assumes a straight cord route.

## Run locally

```sh
npm install
npm run dev
npm test
npm run build
```

Vite serves the app under `/clearfloor/`. The production output is in `dist/`.

## Build period

Built by Kazuma Okamura during Cosmo Hacks 2026, Dec 19 2026 – Jan 18 2027, Middle & High School division.

## AI disclosure

AI tools were used as follows: Muse (planning and verification), Neon / Gemini 4 Neon High via Antigravity CLI (idea selection and pre-build audit/review), and Codex CLI (implementation during the build period). All algorithms were reviewed and are understood by the entrant, who can explain the code and design decisions.

## License

ClearFloor is available under the [MIT License](LICENSE).
