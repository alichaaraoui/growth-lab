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

## V9 (11/29): `#m-v9`, the same tool with the V9 model and the nearest-neighbour bridge
- Model: `models/v9.onnx` + `models/model_v9.json`, exported from `CVAE_v4.2_v6_4_best.pt` (V5.3 `kaggle_run/v4_2_model/best.pt`, the V9 notebook's `as_is`, which scored best). 21 start shapes in the V5.3 order; ONNX vs PyTorch max difference 6e-5.
- `mountCVAE(panel, host, { meta, bridge })`: one worker per model file, so v4.2 (`#m-v42`) is unchanged.
- Cleanup = `nn_bridge.py` from the V9 notebook, ported: 8-connected pieces, the largest is main, pieces under 8 px dropped, every other piece joined closest first by a 2 px bar between the nearest outline pixels, no gap limit (the val pick). Switch: KD tree · Brute force · Off (raw). Switching re-cleans the same network output, so the three are comparable; brute force and the KD tree give the same bridges.
- Results on the method page come from the V9 run's `nn_bridge.md` (test, 250 runs).
