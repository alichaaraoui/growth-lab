// Methods and tools: the text and numbers shown on the Methods and Tools pages.

export const METH = [
 {k:'sim', n:'00', name:'Simulator', by:'Ali Chaaraoui & Jay Anupoju', type:'Rule-based growth', src:['sim'], rep:'01', tool:'sim',
  desc:'The ground truth. A closed line of nodes grows under four rules: repulsion, attraction, alignment and jitter. Edges split when they stretch, so the line lengthens and folds. Every model here learns from its runs.',
  res:[['Runs','2,500'],['Start shapes','21'],['Split','2,000 / 250 / 250']]},
 {k:'v42', n:'01', name:'v4.2 prior', by:'Ali Chaaraoui & Jay Anupoju', type:'CVAE + learned prior', src:['v42'], rep:'23', tool:'cvae',
  desc:'A conditional VAE that learns the filled inside of the closed curve and draws its outline. A global code holds the overall shape, a 32 × 32 local code holds the folds, and a learned prior samples new codes to invent patterns.',
  res:[['Unseen redraws','Line F1 0.944'],['Invented patterns','0.44× line length'],['Pieces','About 7']]},
 {k:'v5', n:'02', name:'V5 prior', by:'Ali Chaaraoui & Jay Anupoju', type:'Autoregressive prior', src:['v5','kept'], rep:'45', tool:null,
  desc:'Writes the CVAE\'s local code grid square by square, then the v4.2 decoder draws it. Patterns that come out as one clean line are kept.',
  res:[['Pieces','5.6'],['Connected','26%'],['Kept','4 of 250'],['With repair passes','21 of 250 kept']]},
 {k:'mask', n:'03', name:'Masked prior + repair', by:'Ali Chaaraoui & Jay Anupoju', type:'Parallel prior + repair', src:['mask','rep'], rep:'34', tool:null,
  desc:'Fills the whole code grid in a few parallel passes instead of one square at a time. Repair passes then refill the squares under broken-off pieces.',
  res:[['Pieces','15.9 → 6.4 with repair'],['Connected','8% → 42%'],['Kept','0 → 13 of 250'],['Time','0.45 s per pattern']]},
 {k:'g65', n:'04', name:'V6.5 growth network', by:'Ali Chaaraoui & Jay Anupoju', type:'Learned growth (U-Net)', src:['g65'], rep:'49', tool:'neural',
  desc:'Learns the growth itself: given the shape now, it predicts the shape one step later, then repeats. Trained on images only, with no physics numbers.',
  res:[['Output','One clean line'],['Copying','0.505 (real runs 0.50)'],['Kept','76 of 250']]},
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
