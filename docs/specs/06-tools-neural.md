# 06 · V6.5 growth network, live (M3) + Compare (M4)

## Blocker
The browser needs `v6_5.onnx`. The weights are at `~/Downloads/AI:ML Research Ferdousi /2026-11-12_V8_images_only/colab_run/runs/02_grownet_v6_5/best.pt`.

- Export in Colab. There's no local torch, and the laptop is never used for heavy compute.
- Reuse the export cell pattern from the V6 notebook (section 4).

## M3 UI
- Same layout as 04. Start from points, a shape or a drawing.
- The grow loop calls the model one step at a time, then cross-fades to the next.
- Black line on the grey tile.

## M4 Compare
- The same start goes through the simulator and V6.5 in two tiles side by side.
- A stage slider moves both.

## Rules
- Never load V6.4 (the `~/neural-growth` main `v6.onnx`).
- Label every output with the method that made it.

## Export (prepared 11/27)
- **Pack:** `tools/v65_export/v65_export_pack.zip` holds `model.py` and `export_onnx.py` from the V6 code, plus `best.pt` and `config.json` from `runs/02_grownet_v6_5`. It's gitignored.
- **Cell:** `tools/v65_export/colab_export_v65.py`. Paste it into one Colab cell on a CPU runtime and upload the pack. It exports, checks that ONNX matches PyTorch to at least 99.9% of pixels, and downloads `v6_5.onnx` and `model_v65.json`.
- **Where the outputs go:** put both in `~/growth-lab/models/`, then build M3.
- **Model contract:** inputs `fill` and `prev` (1,1,256,256), the filled shape now and one step ago, as 0/1 values. Output `logits` is the shape one step (16 simulator iterations) later. The window is ±36 units.

## M3 as built (11/27)
- `js/tools/neural.js` and `js/tools/neural-worker.js`, with `js/engine/v6sim.js` (renderFill, orderPoints, randomStart, resampleClosed) copied from `~/neural-growth/sim.js`.
- **Model:** `models/v6_5.onnx` and `models/model_v65.json`. It was exported locally in a temporary venv because Chrome kept dropping the Colab download; it matches PyTorch on 100% of pixels.
- **Canvas:** 384 px over ±54 units, the same scale as training (256 px over ±36). The model is fully convolutional, so the bigger canvas just gives more room.
- **Each step:** the network makes a next fill, which is cleaned to one line (largest 8-connected piece, holes filled). The outline morphs between steps through blended signed distance fields and is drawn black.
- **Stops** when it touches the edge, the shape vanishes, or it reaches 200 steps. It runs at about 160–180 ms per step on WebGPU.
- **Starts:** 16 shapes, Points (click to place, then Grow), Draw, or Random. There's a speed slider from 0.25× to 3×.

## M4 as built (11/27)
- `#t-compare` (Tool 04) is `mountNeural(panel, host, { compare: true })`.
- **Two tiles:** V6.5 on the left and the real simulator (`v6sim.grow(start, 16)`) on the right. Both start from the same points, and the simulator does 16 iterations per network step.
- **History:** every step's fill (as Uint8) and simulator curve are kept, about 30 MB at 200 steps. The Stage slider scrubs both tiles when paused or done.
- The tools list renumbers the Sample archive to 05.
