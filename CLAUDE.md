# Growth Lab

Growth Lab is the home site for Ali Chaaraoui's differential-growth research (a research project at UNC Charlotte, with Jay Anupoju; advisor Dr. Ferdousi). It does three jobs:

1. **Sample archive.** Every pattern is kept as a sample: simulator runs and real outputs from every model.
2. **Methods.** One page per generation method, with its results.
3. **Tools.** The simulators and models run **live inside the site**, in the same visual system. They are not links out.

The old sites (alichaaraoui.github.io/DifferentialGrowth, /neural-growth, /cvae-growth) stay live and untouched. This repo replaces them over time; it never edits them.

## Stack

- Static site with plain HTML, CSS and ES modules. No framework, no build step. It deploys to GitHub Pages as-is.
- Hash routing in `js/app.js`: `#` home grid · `#index` samples · `#sNN` sample · `#methods` · `#m-<key>` · `#tools` · `#t-<key>` · `#about`.
- Models run in the browser with onnxruntime-web, vendored under `vendor/ort/`. Never load it from a CDN.
- Dev server: `python3 -m http.server 5230` from the repo root. The launch name is `growth-lab`.

## Look (approved 11/27/2026, do not drift)

- **White lab look, black ink only.** No accent colours, no green or teal, no dark mode.
- Reference sites: Yuri Roga (pill bars, tiny text, tables, rounded tiles) and the Flow cafe grid for the home page.
- Pale grey pills `#f3f3f3`, panels `#f6f6f6`, tiles `#efefef` with a 30px radius, rules `#e2e2e2`.
- Type: Inter 11px for body text, and Archivo 800 expanded for the GROWTH LAB wordmark only.
- Samples are drawn as black line on a grey tile using `mix-blend-mode:multiply; filter:grayscale(1) contrast(2.2)`.
- Avoid the generic AI-landing kit: mono eyebrows, crosshairs, a big headline with lede and CTA, "New" pills, glows.
- Keep the home grid sparse: the nav pill bar plus sample tiles and empty grey slots, nothing else.

## Content rules

- Never mention UR2PhD. Say "a research project at UNC Charlotte".
- Credit is always shared: every method, sample and tool is by **Ali Chaaraoui & Jay Anupoju** together. Never credit one of them alone.
- Use V6.5 (images only). Never show V6.4 (physics inputs) or V8.1, V8.2 or V8.3 (never approved).
- Only real outputs. Never mix model seeds with the simulator and call it a result.
- Numbers come from the "Differential Growth: Four Generation Methods" doc and the run folders. Don't invent them.

## Working rules

- Spec first: build one milestone at a time against its spec in `docs/specs/`. Update the spec if reality differs.
- Keep each change minimal. Do exactly what was asked.
- Branch and PR only, never push to main. Ask before creating or pushing a GitHub repo.
- No co-author or "generated with" lines in commits.
- After any change that shows in the browser, check it in the preview at desktop and 500px widths.
