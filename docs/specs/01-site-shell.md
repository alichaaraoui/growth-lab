# 01 · Site shell, 02 · Samples, 03 · Methods (M0, done)

Moved over from the approved prototype (artifact 2YJcXtcwkaMVWVmSdsgT2C, v4).

## 01 · Site shell
- **Sticky pill bar:** Growth Lab (home), Samples, Methods, Tools, About. About is a dropdown panel at the top of the right column.
- **Home:** a 9-column grid of rounded tiles (sample tiles and empty grey slots), with no text cells.
  - Tiles fade in in a scattered order.
  - At ≤820px it becomes 3 columns and the empty cells are hidden.
- **Footer pills:** © 2026 Growth Lab · A research project at UNC Charlotte.

## 02 · Samples
- Filter pills by method, then a table of #, method, start shape, pieces and year.
- Hovering a row shows a thumbnail that follows the cursor.
- The right column is a 2-up tile grid.
- **Sample page:** the information dl, a description, and stages for simulator runs. A wide tile shows the result, with smaller tiles for earlier stages.
- Data comes from `data/samples.json`, built by `tools/build_samples.py`. It holds 56 samples from the simulator, v4.2, V5, V5 kept, masked, masked + repair and V6.5.

## 03 · Methods and the Tools list
- **Methods table** (00–04). Each method page has information, a description, results on test runs, and its tool, with that method's samples on the right.
- **Tools table:** Simulator, CVAE growth, Neural growth, Sample archive.
- **Tool pages:** these become the live tools in M1–M3.
