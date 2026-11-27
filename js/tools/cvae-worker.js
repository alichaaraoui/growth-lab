// Runs the network in a background worker so the page never freezes while it thinks.
// Messages in:  {type:'load', url, base, eps}  |  {type:'run', id, feeds: {name: {data, dims}}}
// Messages out: {type:'progress', p} | {type:'loaded', ok, inputs, ep} | {type:'result', id, out, ms} | {type:'error', id, msg}

importScripts('../../vendor/ort/ort.webgpu.min.js');

let session = null, ep = '', modelBytes = null;

async function fetchModel(url) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`${url}: ${res.status}`);
  const total = +res.headers.get('content-length') || 0;
  if (!res.body || !total) return new Uint8Array(await res.arrayBuffer());
  const reader = res.body.getReader(), parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value); got += value.length;
    postMessage({ type: 'progress', p: Math.min(0.99, got / total) });
  }
  const out = new Uint8Array(got);
  let o = 0; for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
}

async function create(which) {
  if (session) { try { await session.release(); } catch {} session = null; }
  session = await ort.InferenceSession.create(modelBytes, {
    executionProviders: [which], logSeverityLevel: 3,
    enableCpuMemArena: false, enableMemPattern: false,   // lower peak memory (phones)
  });
  ep = which;
}

async function runOnce(m) {
  const feeds = {};
  for (const [k, v] of Object.entries(m.feeds)) feeds[k] = new ort.Tensor('float32', v.data, v.dims);
  const res = await session.run(feeds);
  const out = Float32Array.from(res[session.outputNames[0]].data);
  for (const k in res) res[k].dispose?.();
  return out;
}

onmessage = async ({ data: m }) => {
  if (m.type === 'load') {
    ort.env.logLevel = 'error';
    ort.env.wasm.wasmPaths = m.base + 'vendor/ort/';
    ort.env.wasm.numThreads = 1;
    try { modelBytes = await fetchModel(m.url); } catch (e) { postMessage({ type: 'loaded', ok: false }); return; }
    postMessage({ type: 'progress', p: 1 });
    for (const which of m.eps) {
      try { await create(which); break; } catch (e) { session = null; }
    }
    if (ep === 'wasm') modelBytes = null;   // no fallback needed: free the copy
    postMessage({ type: 'loaded', ok: !!session, inputs: session ? session.inputNames : [], ep });
    return;
  }
  if (m.type === 'run') {
    const t0 = performance.now();
    try {
      const out = await runOnce(m);
      postMessage({ type: 'result', id: m.id, out, ms: performance.now() - t0 }, [out.buffer]);
    } catch (e) {
      // the GPU path failed mid-run: switch to WASM once and retry
      if (ep !== 'wasm' && modelBytes) {
        try {
          await create('wasm'); modelBytes = null;
          const out = await runOnce(m);
          postMessage({ type: 'result', id: m.id, out, ms: performance.now() - t0, ep }, [out.buffer]);
          return;
        } catch (e2) { e = e2; }
      }
      postMessage({ type: 'error', id: m.id, msg: String(e && e.message || e) });
    }
  }
};
