# 04 · Simulator, live (M1)

## Goal
`#t-sim` runs the differential growth simulator inside the site. The tool page keeps the layout of every other detail page:

- the left panel holds information and controls;
- the right side is the big rounded tile, which becomes the live canvas.

## Engine
- Port `~/differential-growth/src/growth.js` (`DifferentialGrowth`, `DEFAULTS`, `STAGES`) and `seeds.js` (`SEEDS`, `fromStroke`) into `js/engine/`, unchanged except for imports.
- Write a new renderer. Don't reuse the old one. It draws a black 1.4px line on the `#efefef` tile and fits the view to the shape's bounds with padding.

## Controls (left panel, existing panel styles)
- **Start shape:** a row of small pills with the SEEDS names, plus **Draw**, where you draw on the tile and the stroke becomes the seed through `fromStroke`.
- **Forces:** repulsion, attraction, alignment and jitter.
  - Each one is a thin slider in the panel style: a hairline track and a black dot.
  - Each has an on/off dot, as in the old app.
- **Geometry:** detail and radius.
- **Readouts:** a dl with nodes, iteration and max edge, updated about 4 times a second.
- **Actions:** pill buttons for Play/Pause, Step, Reset and Download PNG (black on white).

## Behaviour
- Runs with requestAnimationFrame and pauses when the tab is hidden.
- Stops at 8,000 nodes (about 600 iterations from a circle), and the status shows "Done". Steps per frame are time-boxed to about 10 ms.
- prefers-reduced-motion: starts paused.

## Done when
- Circle at default settings visibly grows into folds within about 10 seconds on a laptop.
- Drawing works with mouse and touch.
- At 500px width the tile stacks above the controls.
