// The research behind each method, for the long method pages (#m-<key>).
// Text and numbers from "Differential Growth: Four Generation Methods" (DG_Four_Methods_Overview.pdf)
// and, for V9, the V9 run (v9_results.zip: results.md, nn_bridge.md, reference.json). Don't invent numbers.
// Results tables: cols = column names, rows = [check, ...one value per column]; '—' where a check doesn't apply.

export const RESEARCH = {
 sim: {
  lead: 'The ground truth every model learns from. A closed line of nodes grows under four rules, and the line lengthens and folds until it fills the dish.',
  steps: [
   ['Start', 'A closed line of nodes is placed in one of 21 start shapes, from circles and stars to random points.'],
   ['Grow', 'Each step, four rules move every node: repulsion from nearby nodes, attraction to its neighbours, alignment along the line and a little jitter.'],
   ['Split', 'When an edge stretches too far it splits in two, so the line keeps getting longer and has to fold to fit.']],
  did: [
   ['Dataset', 'Ran the simulator 2,500 times from 21 kinds of start shape and saved every growth frame (the v6_4 dataset).'],
   ['Split', 'Split by run: 2,000 train, 250 val, 250 test. Every model is scored on the same 250 test runs.'],
   ['Images only', 'The models only ever see images of the filled shape, never the simulator\'s physics settings.']],
  tables: [{ title: 'Dataset', cols: ['Value'], rows: [['Runs', '2,500'], ['Start shapes', '21'], ['Split (train / val / test)', '2,000 / 250 / 250']] }],
 },
 v42: {
  rs: 'Given the code of a real test pattern, the decoder draws it back almost exactly: 1.0 pieces, line F1 0.934 on val.',
  ns: 'With no real pattern, the prior invents a code and the same decoder draws it: about half the line of a real pattern, in 9.5 pieces (V5.3 test). Shown here: the same checkpoint\'s own-prior test patterns from the V9 run.',
  lead: 'Jay\'s conditional VAE learns the filled inside of the curve. Given a real pattern\'s own code it redraws it almost perfectly. Its built-in prior invents new codes, and that is where it struggles.',
  steps: [
   ['Encode', 'Each frame becomes a global code (32 numbers, the overall shape) plus a local code: a 32 × 32 grid with 4 numbers per square for the folds.'],
   ['Invent', 'A small prior network, trained alongside the CVAE, predicts the local code grid from the start shape and growth stage, so new codes can be sampled.'],
   ['Draw', 'The decoder turns the code into the filled shape, and its outline is the pattern.']],
  did: [
   ['V5.2', 'Retrained v4.2 because the original best.pt was not available. Its redraw score matched (val line F1 0.934).'],
   ['V5.2 – V5.3', 'Used unchanged as the baseline, first on the original small dataset, then on v6_4.'],
   ['V7', 'Tried to fix its random codes with an MMD loss. It did not help (0.29× line, 43 pieces, 0 of 200 kept), so V7 was parked.']],
  tables: [{ title: 'Results', test: 'Invented: V5.3 test, 200 start shapes. Redraw: real codes of real patterns.',
   cols: ['Redraw · real code', 'Invented · own prior'],
   rows: [['Pieces', '1.0', '9.5'], ['Redraw line F1', '0.934 (val)', '—'], ['Line vs real', '—', '0.51'], ['Connected', '—', '6%'],
     ['Kept', '—', '1 of 200'], ['Copying (real 0.55)', '—', '0.59'], ['Seconds per pattern', '—', '0.015']] }],
  note: 'The invented patterns are small, lopsided blobs with arms and loose bits: half the line of a real pattern.',
 },
 v5: {
  rs: 'V5 writes tiles, so its redraw goes through them: the real code with every square swapped for its nearest of the 2,048 tiles. It stays one piece, line F1 0.962.',
  ns: 'The prior writes a new tile grid square by square: full radial patterns with the right density (0.98× line), but split into 5.6 pieces. Repair passes join many back. V5.3 test.',
  lead: 'A better way to invent the code. The local code grid is turned into tiles, and a transformer writes the grid one square at a time, like writing a sentence word by word.',
  steps: [
   ['Tiles', 'Each square of the CVAE\'s local code grid is matched to one of 2,048 learned tile types.'],
   ['Write', 'A transformer writes the 32 × 32 tile grid square by square.'],
   ['Draw', 'The v4.2 decoder draws the finished grid. Repair passes can then refill the squares under broken-off pieces.']],
  did: [
   ['V5.2', 'Ran Jay\'s V5.1 notebook unchanged for this prior.'],
   ['V5.3', 'Moved to the bigger v6_4 dataset (3 frames per run, 5,992 training frames), on Kaggle (T4, 7.7 h).'],
   ['Settings (val)', '2,048 tile types (redraw through tiles 0.962 F1), transformer of 6 layers, width 256, 8 heads, 20 epochs, temperature 0.8.'],
   ['Repair', 'Added repair passes on top (see Masked prior + repair).']],
  tables: [{ title: 'Results', test: 'V5.3 test, 200 start shapes.',
   cols: ['Redraw · real code', 'V5 prior', '+ repair (3 passes)'],
   rows: [['Pieces', '1.0', '5.6', '5.1'], ['Redraw line F1', '0.962 through tiles', '—', '—'], ['Line vs real', '—', '0.98', '0.98'],
     ['Connected', '—', '26%', '53%'], ['Kept', '—', '4 of 200', '21 of 200'], ['Copying (real 0.55)', '—', '0.54', '0.61'], ['Seconds per pattern', '—', '3.2', '3.4']] }],
  note: 'Full radial patterns with the right density. Where they fail, they break into a few large sections. Real codes reach 1.0 pieces, so the gap comes from how the prior invents codes, not from the CVAE.',
 },
 mask: {
  rs: 'The same 2,048 tiles as V5, so the same redraw: one piece, line F1 0.962.',
  ns: 'The masked prior fills the whole tile grid in a few passes: fast, but on its own the most broken (15.9 pieces). Repair passes bring it to 6.4. V5.3 test.',
  lead: 'The same tiles as V5, but the whole grid is filled at once over a few passes: 15× faster, and on its own the most broken. Repair passes reuse it to join broken pieces back on.',
  steps: [
   ['Hide', 'Every square of the tile grid starts hidden.'],
   ['Guess', 'The masked prior guesses all of them, keeps the most confident guesses and repeats over a fixed number of passes.'],
   ['Repair', 'After decoding, the squares under any broken-off piece are hidden again and refilled so they join the main piece.']],
  did: [
   ['V5.2', 'Rebuilt Jay\'s V5.1 notebook so the masked prior always runs. Passes (8, 12 or 24) and temperature picked on val. Original data: 14.6 pieces, 0 kept, 0.23 s per pattern.'],
   ['V5.3', 'Moved to v6_4 and added repair passes (0–3, chosen on val) for both the masked and the V5 prior. Run on Kaggle.'],
   ['Not run', 'A connectivity-loss test was built but left off to save GPU quota.']],
  tables: [{ title: 'Results', test: 'V5.3 test, 200 start shapes.',
   cols: ['Redraw · real code', 'Masked prior', '+ repair (3 passes)'],
   rows: [['Pieces', '1.0', '15.9', '6.4'], ['Redraw line F1', '0.962 through tiles', '—', '—'], ['Line vs real', '—', '0.66', '0.75'],
     ['Connected', '—', '8%', '42%'], ['Kept', '—', '0 of 200', '13 of 200'], ['Copying (real 0.55)', '—', '0.59', '0.63'], ['Seconds per pattern', '—', '0.22', '0.45']] }],
  note: 'Repair fixes moderate cases (pentagon 16 → 1 piece) but cannot save a badly broken base (ellipse stays at 20). It also raises copying above the real level, so kept patterns need checking for memorisation.',
 },
 g65: {
  rs: 'V6.5 has no code to redraw. The closest test: grow from the real run\'s own start shape and compare with what the simulator grew (tracking line F1 0.51). Always one clean line, but one house texture for every start.',
  ns: null,
  lead: 'Not a CVAE. A network learns one step of growth and repeats it, the way the simulator does. It is the only model that keeps the pattern in one piece on its own.',
  steps: [
   ['Look', 'The network sees the current filled shape, the shape one step earlier, a map of the start points and the growth stage.'],
   ['Step', 'A U-Net predicts the shape one step (16 simulator iterations) later.'],
   ['Repeat', 'Feeding each prediction back in grows a full pattern from any start shape.']],
  did: [
   ['V6 – V6.2', 'Built the step network on random start points. V6.2 reached line F1 0.87 on unseen starts, in one piece.'],
   ['V6.4', 'Trained on v6_4 with the 6 physics settings as extra inputs. Dropped: the models should learn from images only.'],
   ['V6.5', 'V6.4 with the physics inputs removed, trained in the V8 Colab run (width 48, 4,000 steps, unrolled 2 steps on its own outputs).'],
   ['V8', 'Also tried V6.5 to grow and the CVAE to vary it. Light noise kept 1.0 pieces; heavier noise or blending broke it (19–21 pieces).']],
  tables: [{ title: 'Results', test: 'V8 test, 250 v6_4 test runs. No codes here: "redraw" is regrowing the real run from its own start.',
   cols: ['Regrow the real run', 'Invented · grown'],
   rows: [['Tracking the real run (line F1)', '0.51', '—'], ['Pieces', '—', '1.0'], ['One single line', '—', '100%'], ['Line vs real', '—', '1.16'],
     ['Kept', '—', '76 of 250'], ['Copying (real 0.497)', '—', '0.505'], ['Seconds per pattern', '—', '0.27']] }],
  note: 'Every pattern is one folded line with no copying, but one house texture for every start: small or tight starts like the 8-point star come out bigger and smoother than the real runs. The physics settings drive that variety, and the network cannot see them.',
 },
 v9: {
  rs: 'Same CVAE checkpoint as v4.2 (V5.3, 21 start shapes). Given a real pattern\'s code it draws it back: 1.03 pieces, line vs real 0.973, redraw F1 0.999 (V9 test).',
  ns: 'With no real pattern, the prior invents the code: 9.79 pieces on average. The nearest-neighbour bridge then joins every piece: 1 piece, kept 2 → 99 of 250 (V9 test).',
  lead: 'Two fixes asked for in the 11/24 meeting, in order: the growth network as pre-processing, then a nearest-neighbour step after decoding. The second one works: every pattern ends as one piece and kept rises from 2 to 99 of 250.',
  steps: [
   ['Invent', 'The v4.2 CVAE, retrained on the v6_4 runs (21 start shapes), invents a pattern from its own learned prior.'],
   ['Find the pieces', 'The filled shape is split into 8-connected pieces. The largest is the main piece; specks under 8 px are dropped.'],
   ['Bridge', 'Closest first, each piece is joined to the main shape by a 2 px bar between the nearest pair of outline pixels (Euclidean distance, by brute force or a KD tree). Nothing is deleted.']],
  did: [
   ['Data', 'Dropped the 40 debug runs (start shape "debug3") so the data matches the 21-shape checkpoint: 2,500 runs, 2,000 / 250 / 250.'],
   ['Pre-processing', 'Grew extra training frames with V6.5 from the training starts only, then fine-tuned the CVAE three ways for 3 epochs: real frames only (the control), 1 grown frame per 2 real, and 1 grown per real.'],
   ['Post-processing', 'After decoding, the nearest-neighbour bridge. Gap limit (4, 8, 16, 32 px or none) and bar width (2 or 4 px) chosen on val: no limit, 2 px.'],
   ['KD tree', 'Ran the same search with a KD tree: the same nearest pairs on all 250 test patterns, a little faster (22 ms vs 25 ms per pattern).']],
  tables: [
   { title: 'Results', test: 'V9 test, 250 runs. The as-is CVAE, which scored best.',
    cols: ['Redraw · real code', 'Invented · raw', '+ nearest-neighbour bridge'],
    rows: [['Pieces', '1.03', '9.79', '1.0'], ['One single line', '0.916', '0.012', '0.06'], ['Line vs real', '0.973', '0.695', '0.704'],
      ['Kept', '54 of 250', '2 of 250', '99 of 250'], ['Copying (real 0.497)', '0.491', '0.477', '0.477'], ['Redraw F1 (6 stages)', '0.999', '—', '—'],
      ['Seconds per pattern', '0.004', '0.004', '+ 0.022 (KD tree)']] },
   { title: 'Pre-processing test · growth network', test: 'Invented patterns, V9 test, 250 runs. Fine-tuned 3 epochs each.',
    cols: ['Pieces', 'Line vs real', 'Kept', 'Kept + bridge'],
    rows: [['As is (no fine-tuning)', '9.79', '0.695', '2', '99'], ['Real frames only (control)', '8.01', '0.633', '4', '83'],
      ['1 grown per 2 real', '8.12', '0.633', '3', '81'], ['1 grown per real', '8.11', '0.633', '3', '82']] }],
  note: 'The growth network did not help: the grown-frame models score the same as the control, and all three fall a little below the as-is CVAE. The bridge is the win. What it leaves is folding: invented patterns carry about 0.70× the line of a real one, right at the edge of the kept range (0.7–1.3×).',
 },
};
