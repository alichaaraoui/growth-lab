# 05 · CVAE v4.2, live (M2)

## Goal
`#t-cvae` runs Jay's v4.2 CVAE in the browser. Pick a start shape and a growth stage, and it invents a new pattern from the learned prior.

## Source
- Model: `model/v42.onnx` (14 MB) and `model/model.json` from the `claude/jay-v42-cvae-5818ec` branch of `~/neural-growth`. Copy them into `models/`.
- Runtime: `vendor/ort/` from `~/neural-growth`. Copy it unchanged. Use WebGPU first, with a WASM fallback.
- Inference code: port the input building (start-shape mask, stage, randomness) and the output cleanup (threshold, then one closed line) from that branch's `app.js` and `infer.js`.

## UI
- Same layout as 04. The left panel has the start-shape pills, a growth-stage slider, a randomness slider (default 0.4, as v4.2) and a "New pattern" pill.
- The right tile shows the pattern as black line. Below it are six small tiles showing the same code at stages 0.05 → 1.00.
- Readouts: ms per pattern and pieces.

## Done when
- A pattern appears within about 3 seconds of choosing a shape.
- "New pattern" gives a different result.
- The page never loads the model until the tool is opened.

## As built (11/27)
- `js/tools/cvae.js` and `js/tools/cvae-worker.js`. The worker gets an absolute model URL, because a worker resolves relative URLs against its own folder.
- The model loads on first open and is shared after that. It runs on WebGPU (about 65–220 ms per pattern), with WASM on iOS or when there's no GPU.
- The line is marching squares on the network's own logits where the cleanup kept them, drawn black at 86% of the tile.
- On phones the live tile comes first and the extra sample tiles are hidden.
