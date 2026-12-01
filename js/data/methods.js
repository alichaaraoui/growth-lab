// Methods and tools: the text and numbers shown on the Methods and Tools pages.

export const METH = [
 {k:'sim', n:'00', name:'Simulator', by:'Ali Chaaraoui & Jay Anupoju', type:'Rule-based growth', src:['sim'], rep:'01', tool:'sim',
  desc:'The ground truth. A closed line of nodes grows under four rules: repulsion, attraction, alignment and jitter. Edges split when they stretch, so the line lengthens and folds. Every model here learns from its runs.',
  res:[['Runs','2,500'],['Start shapes','21'],['Split','2,000 / 250 / 250']]},
 {k:'v42', n:'01', name:'v4.2 prior', by:'Ali Chaaraoui & Jay Anupoju', type:'CVAE + learned prior', src:['v42'], rep:'23', tool:'cvae',
  desc:'A conditional VAE that learns the filled inside of the closed curve and draws its outline. A global code holds the overall shape, a 32 × 32 local code holds the folds, and a learned prior samples new codes to invent patterns.',
  redraw:[['Line F1','0.944 (unseen)'],['Pieces','1.0'],['Kept with real codes','53 of 250']], res:[['Line vs real','0.44×'],['Pieces','About 7']]},
 {k:'v5', n:'02', name:'V5 prior', by:'Ali Chaaraoui & Jay Anupoju', type:'Autoregressive prior', src:['v5','kept'], rep:'45', tool:null,
  desc:'Writes the CVAE\'s local code grid square by square, then the v4.2 decoder draws it. Patterns that come out as one clean line are kept.',
  redraw:[['Line F1','0.962 through the 2,048 tiles'],['Pieces','1.0 (real codes)']], res:[['Pieces','5.6'],['Connected','26%'],['Kept','4 of 250'],['With repair passes','21 of 250 kept']]},
 {k:'mask', n:'03', name:'Masked prior + repair', by:'Ali Chaaraoui & Jay Anupoju', type:'Parallel prior + repair', src:['mask','rep'], rep:'34', tool:null,
  desc:'Fills the whole code grid in a few parallel passes instead of one square at a time. Repair passes then refill the squares under broken-off pieces.',
  redraw:[['Line F1','0.962 through the same 2,048 tiles'],['Pieces','1.0 (real codes)']], res:[['Pieces','15.9 → 6.4 with repair'],['Connected','8% → 42%'],['Kept','0 → 13 of 250'],['Time','0.45 s per pattern']]},
 {k:'g65', n:'04', name:'V6.5 growth network', by:'Ali Chaaraoui & Jay Anupoju', type:'Learned growth (U-Net)', src:['g65'], rep:'49', tool:'neural',
  desc:'Learns the growth itself: given the shape now, it predicts the shape one step later, then repeats. Trained on images only, with no physics numbers.',
  redraw:[['Tracking the real run','Line F1 0.51'],['Note','Grows from the real start, no codes']], res:[['Output','One clean line'],['Copying','0.505 (real runs 0.50)'],['Kept','76 of 250']]},
 {k:'v9', n:'05', name:'V9 · CVAE + nearest-neighbour bridge', by:'Ali Chaaraoui & Jay Anupoju', type:'CVAE + post-processing', src:['v9'], rep:'57', tool:'v9',
  desc:'The v4.2 CVAE retrained on the v6_4 runs (21 start shapes) invents a pattern from its learned prior. Then a nearest-neighbour bridge joins every broken-off piece to the main shape, closest first, with a 2 px bar between the nearest pair of outline pixels (Euclidean distance, by brute force or a KD tree). Nothing is deleted. Fine-tuning the CVAE on V6.5-grown frames was also tested and did not beat this model.',
  redraw:[['Line vs real','0.973'],['Pieces','1.03'],['Kept','54 of 250'],['Redraw F1 (6 stages)','0.999']], res:[['Pieces','9.79 → 1'],['Kept','2 → 99 of 250'],['Line vs real','0.695 → 0.704'],['Mean gap','4.8 px'],['Brute vs KD tree','Same pairs, KD tree faster']]},
];
export const TOOLS = [
 {k:'sim', n:'01', name:'Simulator', method:'sim', status:'Live in this page', url:null, reps:['01','03','10'],
  desc:'Grow a line from a start shape or your own drawing. Switch each rule on and off, tune it while it grows, and download the result.'},
 {k:'cvae', n:'02', name:'CVAE growth', method:'v42', status:'Live in this page', url:null, reps:['23','21','26'],
  desc:'The v4.2 CVAE runs right here. Pick a start shape and a growth stage and it invents a new pattern from its learned prior, cleaned into one closed line. The strip below shows the same code at six stages.'},
 {k:'neural', n:'03', name:'Neural growth', method:'g65', status:'Live in this page', url:null, reps:['49','52','54'],
  desc:'The V6.5 growth network runs right here. Pick a shape, place points or draw one, and the network grows it one step (16 simulator iterations) at a time from images alone: the shape now and one step ago in, the next shape out.'},
 {k:'compare', n:'04', name:'Compare', method:'g65', status:'Live in this page', url:null, reps:['01','51','49'],
  desc:'The same start grown twice, side by side: the V6.5 growth network on the left and the real simulator on the right, 16 simulator iterations per network step. Pause or finish, then drag Stage to scrub both back through time together.'},
 {k:'archive', n:'05', name:'Sample archive', method:null, status:'Live', url:'#index', reps:['18','35','48'],
  desc:'This library: every sample we keep, from every method, with its numbers.'},
];
