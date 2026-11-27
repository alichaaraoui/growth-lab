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
