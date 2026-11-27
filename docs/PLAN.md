# Build plan

One milestone per session, each against its spec. A milestone is done when it works in the preview at 1440px and 500px and its spec matches the code.

| # | Milestone | Spec | Status |
|---|---|---|---|
| M0 | Site shell: pill nav, home grid, samples, methods and tools pages, moved over from the approved artifact | 01, 02, 03 | Done 11/27 |
| M1 | **Simulator live in the Tools page**, using the engine from `~/differential-growth/src/growth.js` and restyled | 04 | Done 11/27 |
| M2 | **CVAE v4.2 live**, with `v42.onnx` from the `claude/jay-v42-cvae-5818ec` branch of `~/neural-growth` and onnxruntime-web | 05 | Done 11/27 |
| M3 | **V6.5 growth network live**: export ONNX from `runs/02_grownet_v6_5/best.pt` in Colab, then the grow loop in the page | 06 | Done 11/27 |
| M4 | Compare: the same start shape through the simulator and each model, side by side | 06 | Done 11/27 |
| M5 | Deploy: a GitHub repo and Pages, after Jay and Dr. Ferdousi have seen it | 07 | Next, ask first |

## Repo layout

```
index.html            page shell and nav
css/site.css          the look (tokens at the top)
js/app.js             router + views (home, samples, methods, tools)
js/data/methods.js    METH + TOOLS (text and numbers)
js/tools/simulator.js M1, the live simulator view
js/tools/cvae.js      M2
js/tools/neural.js    M3
js/engine/            simulator engine, ported from ~/differential-growth
data/samples.json     sample list (built by tools/build_samples.py)
assets/samples/       sample images, thickened black-on-white PNGs
vendor/ort/           onnxruntime-web (M2)
models/               .onnx files (M2, M3)
tools/build_samples.py builds samples.json + assets from the research folders
```
