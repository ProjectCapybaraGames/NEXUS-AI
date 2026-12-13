// word-weights.js
// Every word owns real learned weights:
//   in[w]   a D-dimensional weight vector (the word as an input / "center" word)
//   out[w]  a D-dimensional weight vector (the word as a predicted / "context" word)
//   bIn[w]  a scalar weight for the word as input
//   bOut[w] a scalar weight for the word as output
// They are trained with skip-gram + negative sampling: for every (word, neighbour) pair
// the model computes dot products, a sigmoid, a loss, and gradients, then updates the
// weights. That is the same forward -> loss -> backward -> update loop real networks use.
//
// biasFor() turns the trained weights into a Map<word, number> that plugs straight into
// nextTransformerToken's `bridgeBias` option, so the Transformer's logits get nudged by
// what the word weights learned.

const WORD = /^[a-z]+(?:['’][a-z]+)?$/;
const sigmoid = (x) => 1 / (1 + Math.exp(-Math.max(-30, Math.min(30, x))));
const tick = () => new Promise((resolve) => setImmediate(resolve));

function makeRng(seed) {
  let s = seed >>> 0 || 1;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 4294967296; };
}

export class WordWeights {
  constructor({ dim = 64, window = 4, negatives = 5, maxVocab = 20000, minCount = 1, seed = 12345 } = {}) {
    Object.assign(this, { dim, window, negatives, maxVocab, minCount, seed });
    this.vocab = []; this.index = new Map(); this.counts = [];
    this.inW = new Float32Array(0); this.outW = new Float32Array(0);
    this.bIn = new Float32Array(0); this.bOut = new Float32Array(0);
    this.stats = { epochs: 0, pairs: 0, multiplyAdds: 0, lastLoss: null, lossHistory: [], trainedAt: null };
  }

  get parameters() { return this.vocab.length * (2 * this.dim + 2); }

  // ---- build the vocabulary and give every word freshly initialised weights ----
  build(tokens) {
    const freq = new Map();
    for (const raw of tokens) { const t = String(raw).toLowerCase(); if (WORD.test(t)) freq.set(t, (freq.get(t) || 0) + 1); }
    const kept = [...freq].filter(([, n]) => n >= this.minCount).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, this.maxVocab);
    this.vocab = kept.map(([w]) => w);
    this.counts = kept.map(([, n]) => n);
    this.index = new Map(this.vocab.map((w, i) => [w, i]));
    const V = this.vocab.length, D = this.dim, rand = makeRng(this.seed);
    this.inW = new Float32Array(V * D);
    for (let i = 0; i < this.inW.length; i++) this.inW[i] = (rand() - 0.5) / D;
    this.outW = new Float32Array(V * D);
    this.bIn = new Float32Array(V); this.bOut = new Float32Array(V);
    this.buildNegTable();
    return V;
  }

  // unigram^0.75 table for choosing negative examples
  buildNegTable() {
    const V = this.vocab.length;
    const total = this.counts.reduce((s, n) => s + Math.pow(n, 0.75), 0), size = Math.min(1_000_000, Math.max(10_000, V * 100));
    this.negTable = new Int32Array(size);
    let word = 0, acc = Math.pow(this.counts[0] || 1, 0.75) / total;
    for (let i = 0; i < size; i++) { this.negTable[i] = word; if (i / size > acc && word < V - 1) { word++; acc += Math.pow(this.counts[word], 0.75) / total; } }
  }

  // ---- training: many real calculations per token pair ----
  async train(tokens, { epochs = 5, lr = 0.05, onProgress = () => {}, yieldEvery = 20000 } = {}) {
    if (!this.vocab.length) this.build(tokens);
    if (!this.negTable) this.buildNegTable();
    const V = this.vocab.length, D = this.dim, neg = this.negatives;
    const ids = []; for (const raw of tokens) { const i = this.index.get(String(raw).toLowerCase()); if (i !== undefined) ids.push(i); }
    if (ids.length < 2) throw new Error("Not enough known words to train word weights.");
    const rand = makeRng(this.seed + this.stats.epochs * 7919), totalWords = this.counts.reduce((a, b) => a + b, 0);
    const keepProb = this.counts.map((n) => { const f = n / totalWords, t = 1e-3; return f <= t ? 1 : Math.min(1, Math.sqrt(t / f) + t / f); });
    const { inW, outW, bIn, bOut, negTable } = this, grad = new Float32Array(D);
    const totalSteps = epochs * ids.length; let step = 0, sinceYield = 0;
    for (let epoch = 0; epoch < epochs; epoch++) {
      let loss = 0, pairs = 0;
      for (let pos = 0; pos < ids.length; pos++, step++) {
        const center = ids[pos]; if (rand() > keepProb[center]) continue;
        const rate = Math.max(lr * 0.02, lr * (1 - step / totalSteps)), span = 1 + Math.floor(rand() * this.window);
        for (let off = -span; off <= span; off++) {
          const at = pos + off; if (off === 0 || at < 0 || at >= ids.length) continue;
          const target = ids[at], cBase = center * D; grad.fill(0);
          for (let k = 0; k <= neg; k++) {
            const word = k === 0 ? target : negTable[Math.floor(rand() * negTable.length)], label = k === 0 ? 1 : 0;
            if (k > 0 && word === target) continue;
            const oBase = word * D; let dot = bIn[center] + bOut[word];
            for (let d = 0; d < D; d++) dot += inW[cBase + d] * outW[oBase + d];      // forward
            const p = sigmoid(dot), g = (label - p) * rate;                              // loss gradient
            loss -= Math.log(Math.max(1e-7, label ? p : 1 - p));
            for (let d = 0; d < D; d++) { grad[d] += g * outW[oBase + d]; outW[oBase + d] += g * inW[cBase + d]; } // backward
            bIn[center] += g * 0.1; bOut[word] += g * 0.1;
            this.stats.multiplyAdds += 3 * D + 6;
          }
          for (let d = 0; d < D; d++) inW[cBase + d] += grad[d];
          pairs++; sinceYield++;
        }
        if (sinceYield >= yieldEvery) { sinceYield = 0; await tick(); }
      }
      const mean = loss / Math.max(1, pairs);
      Object.assign(this.stats, { epochs: this.stats.epochs + 1, pairs: this.stats.pairs + pairs, lastLoss: mean, trainedAt: new Date().toISOString() });
      this.stats.lossHistory.push(Number(mean.toFixed(4)));
      onProgress({ epoch: epoch + 1, epochs, loss: mean, pairs });
      await tick();
    }
    return this.summary();
  }

  // ---- inspection ----
  vector(word) { const i = this.index.get(String(word).toLowerCase()); return i === undefined ? null : this.inW.subarray(i * this.dim, (i + 1) * this.dim); }
  weightOf(word) { const i = this.index.get(String(word).toLowerCase()); return i === undefined ? null : { in: this.bIn[i], out: this.bOut[i], norm: Math.hypot(...this.vector(word)) }; }
  similarity(a, b) {
    const x = this.vector(a), y = this.vector(b); if (!x || !y) return null;
    let dot = 0, nx = 0, ny = 0; for (let d = 0; d < this.dim; d++) { dot += x[d] * y[d]; nx += x[d] * x[d]; ny += y[d] * y[d]; }
    return dot / (Math.sqrt(nx * ny) || 1);
  }
  nearest(word, n = 8) {
    const x = this.vector(word); if (!x) return [];
    const out = []; for (const other of this.vocab) if (other !== word) out.push([other, this.similarity(word, other)]);
    return out.sort((a, b) => b[1] - a[1]).slice(0, n);
  }
  summary() { return { words: this.vocab.length, dimensions: this.dim, parameters: this.parameters, ...this.stats, lossHistory: this.stats.lossHistory.slice(-20) }; }

  // ---- inference: score EVERY word in the vocabulary against the context ----
  // h = average of the context words' weight vectors; score(v) = h . out[v] + weights.
  // That is V x D multiply-adds per call, and the result becomes a logit bias.
  biasFor(contextWords, { maxBias = 1.2, top = 200, minZ = 0.5 } = {}) {
    const D = this.dim, V = this.vocab.length, used = [];
    for (const raw of contextWords || []) { const i = this.index.get(String(raw).toLowerCase()); if (i !== undefined) used.push(i); }
    const result = new Map(); if (!used.length || !V) return result;
    const h = new Float32Array(D); let bias = 0;
    used.forEach((i, rank) => { const w = 0.5 + 0.5 * (rank + 1) / used.length; bias += w * this.bIn[i]; for (let d = 0; d < D; d++) h[d] += w * this.inW[i * D + d]; });   // recent words count more
    const norm = used.reduce((s, _, r) => s + 0.5 + 0.5 * (r + 1) / used.length, 0);
    for (let d = 0; d < D; d++) h[d] /= norm; bias /= norm;
    const scores = new Float32Array(V); let mean = 0;
    for (let v = 0; v < V; v++) { let s = bias + this.bOut[v]; const base = v * D; for (let d = 0; d < D; d++) s += h[d] * this.outW[base + d]; scores[v] = s; mean += s; }
    mean /= V; let variance = 0; for (let v = 0; v < V; v++) variance += (scores[v] - mean) ** 2;
    const sd = Math.sqrt(variance / V) || 1;
    const ranked = Array.from(scores, (s, v) => [v, (s - mean) / sd]).filter(([, z]) => z >= minZ).sort((a, b) => b[1] - a[1]).slice(0, top);
    for (const [v, z] of ranked) result.set(this.vocab[v], Math.min(maxBias, maxBias * (z - minZ) / 3 + 0.05));
    this.stats.multiplyAdds += V * D;
    return result;
  }

  // ---- save / load (Float32 arrays stored as base64) ----
  toJSON() {
    const b64 = (a) => Buffer.from(a.buffer, a.byteOffset, a.byteLength).toString("base64");
    return { kind: "NexusWordWeights-v1", dim: this.dim, window: this.window, negatives: this.negatives, vocab: this.vocab, counts: this.counts, stats: this.stats, inW: b64(this.inW), outW: b64(this.outW), bIn: b64(this.bIn), bOut: b64(this.bOut) };
  }
  static fromJSON(data) {
    if (data?.kind !== "NexusWordWeights-v1") throw new Error("Not a NEXUS word-weights file.");
    const m = new WordWeights({ dim: data.dim, window: data.window, negatives: data.negatives });
    const f32 = (s) => { const b = Buffer.from(s, "base64"); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
    Object.assign(m, { vocab: data.vocab, counts: data.counts, stats: data.stats, inW: f32(data.inW), outW: f32(data.outW), bIn: f32(data.bIn), bOut: f32(data.bOut) });
    m.index = new Map(m.vocab.map((w, i) => [w, i]));
    return m;
  }
}
