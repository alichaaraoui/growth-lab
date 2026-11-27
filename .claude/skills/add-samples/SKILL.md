---
name: add-samples
description: Add or rebuild Growth Lab samples from the research folders into data/samples.json + assets/samples
---

1. Edit the source lists in `tools/build_samples.py`.
   - Simulator runs come from `~/Downloads/export_final_iterations`.
   - Model crops come from the figures in `~/Downloads/AI:ML Research Ferdousi /`.
2. Crop with ffmpeg (`crop=w:h:x:y`). The shell is zsh, so arrays start at 1: loop over values, not indexes.
3. Thicken thin 1px simulator lines with one `erosion` pass so they read at tile size.
4. Run `python3 tools/build_samples.py`, then check a contact sheet before trusting the crops.
5. Only use real outputs from approved methods: never V6.4, V8.1–8.3, or hybrid seeds.
6. Then run `uv run --with numpy --with pillow --with scipy --with scikit-image python tools/build_specimens.py`. It builds `assets/specimens/NN.png` (R = growth age, G = saved outlines by frame) and adds `spec`, `aged` and `stageAt` to `samples.json`.
   - **Order matters:** `build_samples.py` rewrites `samples.json`, so `build_specimens.py` always runs second.
   - Only runs with saved iteration frames are aged. Model outputs and runs saved without frames get one colour, so the site never implies a growth history it doesn't have.
