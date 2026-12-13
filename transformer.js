import { availableParallelism } from "node:os";

// A small, original decoder-only Transformer implemented with plain JavaScript
// and typed arrays. No tensor, autograd, or model library is used here.
export const CONFIG = {
  architecture: "NexusPureDecoderTransformer-v1-8x4-128-context2500",
  layers: 8,
  contextLength: 2500,
  dModel: 128,
  heads: 4,
  feedForward: 512,
  vocabLimit: 5120,
  tiedEmbeddings: false,
  batchSize: 2,
  gpuMemoryCapPercent: null,
  trainingSequenceLength: 64
};
export const SPECIAL_TOKENS = ["<|system|>", "<|user|>", "<|assistant|>", "<|end|>", "<|code|>", "<|/code|>", "<|file|>", "<|/file|>", "<|make_file|>", "<|/make_file|>"];
export let ACTIVE_BACKEND = "pure-js-cpu";
export const CPU_TRAINING_THREADS = Math.max(1, Math.floor((availableParallelism?.() || 1) * 0.6));

const WORD_TOKEN = /<\|\/?(?:system|user|assistant|end|code|file|make_file)\|>|[A-Za-z]+(?:['’][A-Za-z]+)?|\d+(?:\.\d+)?|[^\s\w]/g;
const CODE_TOKEN = /<\|\/?(?:system|user|assistant|end|code|file|make_file)\|>| ?(?:[A-Za-z_$][A-Za-z0-9_$]*|\d+(?:\.\d+)?|===|!==|==|!=|<=|>=|=>|\+\+|--|&&|\|\||\?\?|\.\.\.|\.\.|::|[^\s])|[ \t]+/g;
let seedState = 0x4e455855;
const random = () => {
  seedState = (Math.imul(seedState, 1664525) + 1013904223) >>> 0;
  return seedState / 0x100000000;
};

export function tokenize(text) {
  return (String(text).match(WORD_TOKEN) || []).map((token) => token.startsWith("<|") ? token : token.toLowerCase());
}
export function tokenizeCode(text) {
  const result = [];
  const lines = String(text).replace(/\r\n?/g, "\n").split("\n");
  lines.forEach((line, index) => {
    const indent = line.match(/^[ \t]+/)?.[0] || "";
    if (indent) result.push(indent);
    result.push(...(line.slice(indent.length).match(CODE_TOKEN) || []));
    if (index < lines.length - 1) result.push("\n");
  });
  return result;
}
export function isCodeCheckpoint(checkpoint) { return String(checkpoint?.tokenizer || "").startsWith("code-aware"); }
export function tokenizeFor(checkpoint) { return isCodeCheckpoint(checkpoint) ? tokenizeCode : tokenize; }
export function detokenizeCode(tokens) {
  return tokens.filter((token) => !/^<\|\/?(?:system|user|assistant|end|code|file|make_file)\|>$/.test(token) && !["<eos>", "<unk>", "<bos>"].includes(token)).join("");
}
export function makeVocab(tokens, max = CONFIG.vocabLimit, seedWords = [], lowercaseSeeds = true) {
  const counts = new Map();
  for (const token of tokens) counts.set(token, (counts.get(token) || 0) + 1);
  const vocab = ["<unk>", "<bos>", "<eos>", ...SPECIAL_TOKENS];
  const ordered = [...counts].sort((a, b) => b[1] - a[1]).map(([token]) => token);
  for (const raw of [...ordered, ...seedWords]) {
    const token = lowercaseSeeds && !String(raw).startsWith("<|") ? String(raw).toLowerCase() : String(raw);
    if (!vocab.includes(token)) vocab.push(token);
    if (vocab.length >= max) break;
  }
  return { vocab, ids: new Map(vocab.map((token, index) => [token, index])) };
}
export function estimateParameters(config = CONFIG, vocabSize = config.vocabLimit) {
  const d = config.dModel, f = config.feedForward, v = vocabSize;
  const embeddings = v * d + config.contextLength * d;
  const norms = d * 2 + config.layers * d * 4;
  const layerWeights = config.layers * (4 * d * d + 2 * d * f + 9 * d + f);
  return embeddings + norms + layerWeights + d * v + v;
}
export function layerBreakdown(config = CONFIG, vocabSize = config.vocabLimit) {
  const d = Number(config.dModel), f = Number(config.feedForward), v = Number(vocabSize), rows = [];
  rows.push({ name: "Token embeddings", dimensions: `${v} × ${d}`, parameters: v * d });
  rows.push({ name: "Position embeddings", dimensions: `${config.contextLength} × ${d}`, parameters: config.contextLength * d });
  for (let layer = 0; layer < Number(config.layers); layer++) {
    rows.push({ name: `Block ${layer + 1} · attention`, dimensions: `${d} × ${d} × 4`, parameters: 4 * d * d + 4 * d });
    rows.push({ name: `Block ${layer + 1} · MLP`, dimensions: `${d} × ${f} × ${d}`, parameters: 2 * d * f + f + d });
    rows.push({ name: `Block ${layer + 1} · layer norms`, dimensions: `2 × ${d}`, parameters: 4 * d });
  }
  rows.push({ name: "Final layer norm", dimensions: `${d}`, parameters: 2 * d });
  rows.push({ name: "Output head", dimensions: `${d} × ${v}`, parameters: d * v + v });
  return rows;
}

function gaussian() {
  const u1 = Math.max(1e-12, random()), u2 = random();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}
function normalWeights(length, scale = 0.02) {
  const values = new Float32Array(length);
  for (let i = 0; i < length; i++) values[i] = gaussian() * scale;
  return values;
}
function newWeights(vocabSize, config) {
  const d = config.dModel, f = config.feedForward, s = config.contextLength, weights = Object.create(null);
  weights.emb = normalWeights(vocabSize * d);
  weights.pos = normalWeights(s * d);
  weights.lnf_g = new Float32Array(d).fill(1);
  weights.lnf_b = new Float32Array(d);
  weights.wo = normalWeights(d * vocabSize);
  weights.bo = new Float32Array(vocabSize);
  for (let layer = 0; layer < config.layers; layer++) {
    const prefix = `l${layer}_`;
    for (const projection of ["wq", "wk", "wv", "wo"]) {
      const residualProjection = projection === "wo" ? 0.02 / Math.sqrt(2 * config.layers) : 0.02;
      weights[prefix + projection] = normalWeights(d * d, residualProjection);
      weights[prefix + projection.replace("w", "b")] = new Float32Array(d);
    }
    weights[prefix + "g1"] = new Float32Array(d).fill(1);
    weights[prefix + "n1"] = new Float32Array(d);
    weights[prefix + "g2"] = new Float32Array(d).fill(1);
    weights[prefix + "n2"] = new Float32Array(d);
    weights[prefix + "w1"] = normalWeights(d * f);
    weights[prefix + "b1"] = new Float32Array(f);
    weights[prefix + "w2"] = normalWeights(f * d, 0.02 / Math.sqrt(2 * config.layers));
    weights[prefix + "b2"] = new Float32Array(d);
  }
  return weights;
}
function modelFromCheckpoint(checkpoint) {
  if (!checkpoint || checkpoint.architecture !== CONFIG.architecture || !checkpoint.weights) return null;
  const weights = Object.create(null);
  for (const [name, values] of Object.entries(checkpoint.weights)) weights[name] = Float32Array.from(values);
  return { weights, config: checkpoint, dispose() {} };
}
function saveWeights(weights) {
  return Object.fromEntries(Object.entries(weights).map(([name, values]) => [name, Array.from(values)]));
}
function layerNorm(input, rows, dims, gamma, beta, saveCache = true) {
  const output = new Float32Array(input.length), xhat = saveCache ? new Float32Array(input.length) : null, inv = saveCache ? new Float32Array(rows) : null, means = saveCache ? new Float32Array(rows) : null, variances = saveCache ? new Float32Array(rows) : null;
  for (let row = 0; row < rows; row++) {
    const offset = row * dims;
    let mean = 0;
    for (let col = 0; col < dims; col++) mean += input[offset + col];
    mean /= dims;
    let variance = 0;
    for (let col = 0; col < dims; col++) { const centered = input[offset + col] - mean; variance += centered * centered; }
    variance /= dims;
    const inverse = 1 / Math.sqrt(variance + 1e-5);
    if (saveCache) { means[row] = mean; variances[row] = variance; inv[row] = inverse; }
    for (let col = 0; col < dims; col++) {
      const normalized = (input[offset + col] - mean) * inverse;
      if (saveCache) xhat[offset + col] = normalized;
      output[offset + col] = normalized * gamma[col] + beta[col];
    }
  }
  return { output, xhat, inv, means, variances };
}
function layerNormBackward(gradient, cache, rows, dims, gamma, gradGamma, gradBeta) {
  const result = new Float32Array(gradient.length);
  for (let row = 0; row < rows; row++) {
    const offset = row * dims;
    let mean = 0, meanTimesX = 0;
    for (let col = 0; col < dims; col++) {
      const value = gradient[offset + col], x = cache.xhat[offset + col], scaled = value * gamma[col];
      gradGamma[col] += value * x; gradBeta[col] += value;
      mean += scaled; meanTimesX += scaled * x;
    }
    mean /= dims; meanTimesX /= dims;
    for (let col = 0; col < dims; col++) {
      const scaled = gradient[offset + col] * gamma[col];
      result[offset + col] = cache.inv[row] * (scaled - mean - cache.xhat[offset + col] * meanTimesX);
    }
  }
  return result;
}
function linear(input, rows, inDim, outDim, weight, bias) {
  const output = new Float32Array(rows * outDim);
  for (let row = 0; row < rows; row++) for (let i = 0; i < inDim; i++) {
    const value = input[row * inDim + i];
    if (!value) continue;
    const wOffset = i * outDim, yOffset = row * outDim;
    for (let j = 0; j < outDim; j++) output[yOffset + j] += value * weight[wOffset + j];
  }
  for (let row = 0; row < rows; row++) for (let j = 0; j < outDim; j++) output[row * outDim + j] += bias[j];
  return output;
}
function linearBackward(input, rows, inDim, outDim, weight, outputGradient, weightGradient, biasGradient) {
  const inputGradient = new Float32Array(rows * inDim);
  for (let row = 0; row < rows; row++) for (let i = 0; i < inDim; i++) {
    let sum = 0; const wOffset = i * outDim, x = input[row * inDim + i], yOffset = row * outDim;
    for (let j = 0; j < outDim; j++) {
      const gradient = outputGradient[yOffset + j];
      weightGradient[wOffset + j] += x * gradient;
      sum += weight[wOffset + j] * gradient;
      if (row === 0 && i === 0) biasGradient[j] += gradient;
    }
    inputGradient[row * inDim + i] = sum;
  }
  for (let row = 1; row < rows; row++) for (let j = 0; j < outDim; j++) biasGradient[j] += outputGradient[row * outDim + j];
  return inputGradient;
}
function gelu(value) { return 0.5 * value * (1 + Math.tanh(0.7978845608 * (value + 0.044715 * value * value * value))); }
function geluDerivative(value) {
  const cube = value * value * value, inner = 0.7978845608 * (value + 0.044715 * cube), t = Math.tanh(inner);
  return 0.5 * (1 + t) + 0.5 * value * (1 - t * t) * 0.7978845608 * (1 + 0.134145 * value * value);
}
function dropout(input, probability, training) {
  if (!training || probability <= 0) return { output: input, scale: null };
  const scale = new Float32Array(input.length), output = new Float32Array(input.length), keepScale = 1 / (1 - probability);
  for (let i = 0; i < input.length; i++) {
    const multiplier = random() < probability ? 0 : keepScale;
    scale[i] = multiplier;
    output[i] = input[i] * multiplier;
  }
  return { output, scale };
}
function forward(model, ids, { training = false, dropoutProbability = 0, captureCache = training } = {}) {
  const config = model.config, { dModel: d, heads, feedForward: f } = config, rows = ids.length, weights = model.weights, headDim = d / heads;
  captureCache = Boolean(captureCache || training);
  const x0 = new Float32Array(rows * d);
  for (let row = 0; row < rows; row++) {
    const token = (ids[row] >= 0 && ids[row] < config.vocab.length) ? ids[row] : 0;
    const e = token * d, p = row * d;
    for (let col = 0; col < d; col++) x0[p + col] = weights.emb[e + col] + weights.pos[p + col];
  }
  let x = x0;
  const caches = captureCache ? [] : null;
  for (let layer = 0; layer < config.layers; layer++) {
    const prefix = `l${layer}_`, input = x;
    const norm1 = layerNorm(input, rows, d, weights[prefix + "g1"], weights[prefix + "n1"], captureCache);
    const q = linear(norm1.output, rows, d, d, weights[prefix + "wq"], weights[prefix + "bq"]);
    const k = linear(norm1.output, rows, d, d, weights[prefix + "wk"], weights[prefix + "bk"]);
    const v = linear(norm1.output, rows, d, d, weights[prefix + "wv"], weights[prefix + "bv"]);
    const probabilities = captureCache ? new Float32Array(heads * rows * rows) : null, attentionDropoutScale = captureCache ? new Float32Array(heads * rows * rows) : null, attended = new Float32Array(rows * d), scale = 1 / Math.sqrt(headDim);
    for (let head = 0; head < heads; head++) for (let i = 0; i < rows; i++) {
      const scores = new Float32Array(i + 1); let max = -Infinity;
      for (let j = 0; j <= i; j++) {
        let score = 0;
        for (let col = 0; col < headDim; col++) score += q[i * d + head * headDim + col] * k[j * d + head * headDim + col];
        score *= scale; scores[j] = score; if (score > max) max = score;
      }
      let denom = 0;
      for (let j = 0; j <= i; j++) { scores[j] = Math.exp(scores[j] - max); denom += scores[j]; }
      for (let j = 0; j <= i; j++) {
        const probability = scores[j] / denom;
        if (captureCache) probabilities[(head * rows + i) * rows + j] = probability;
        const dropoutScale = training && random() < dropoutProbability ? 0 : training ? 1 / (1 - dropoutProbability) : 1;
        if (captureCache) attentionDropoutScale[(head * rows + i) * rows + j] = dropoutScale;
        for (let col = 0; col < headDim; col++) attended[i * d + head * headDim + col] += probability * dropoutScale * v[j * d + head * headDim + col];
      }
    }
    const attentionOut = linear(attended, rows, d, d, weights[prefix + "wo"], weights[prefix + "bo"]);
    const droppedAttention = dropout(attentionOut, dropoutProbability, training);
    const residual1 = new Float32Array(rows * d);
    for (let i = 0; i < residual1.length; i++) residual1[i] = input[i] + droppedAttention.output[i];
    const norm2 = layerNorm(residual1, rows, d, weights[prefix + "g2"], weights[prefix + "n2"], captureCache);
    const hiddenPre = linear(norm2.output, rows, d, f, weights[prefix + "w1"], weights[prefix + "b1"]), hidden = new Float32Array(hiddenPre.length);
    for (let i = 0; i < hidden.length; i++) hidden[i] = gelu(hiddenPre[i]);
    const mlpOut = linear(hidden, rows, f, d, weights[prefix + "w2"], weights[prefix + "b2"]);
    const droppedMlp = dropout(mlpOut, dropoutProbability, training);
    x = new Float32Array(rows * d);
    for (let i = 0; i < x.length; i++) x[i] = residual1[i] + droppedMlp.output[i];
    if (captureCache) caches.push({ input, norm1, q, k, v, probabilities, attentionDropoutScale, droppedAttentionScale: droppedAttention.scale, attended, residual1, norm2, hiddenPre, hidden, droppedMlpScale: droppedMlp.scale });
  }
  const finalNorm = layerNorm(x, rows, d, weights.lnf_g, weights.lnf_b, captureCache);
  const logits = linear(finalNorm.output, rows, d, config.vocab.length, weights.wo, weights.bo);
  return { logits, cache: captureCache ? { x0, caches, finalNorm, finalInput: x, finalNormOutput: finalNorm.output, rows, d } : null };
}
function emptyGradients(weights) {
  const result = Object.create(null);
  for (const [name, values] of Object.entries(weights)) result[name] = new Float32Array(values.length);
  return result;
}
function backward(model, cache, logitsGradient, grads, tokenIds) {
  const config = model.config, weights = model.weights, { dModel: d, heads, feedForward: f } = config, rows = cache.rows, headDim = d / heads;
  let dHidden = linearBackward(cache.finalNormOutput, rows, d, config.vocab.length, weights.wo, logitsGradient, grads.wo, grads.bo);
  dHidden = layerNormBackward(dHidden, cache.finalNorm, rows, d, weights.lnf_g, grads.lnf_g, grads.lnf_b);
  for (let layer = config.layers - 1; layer >= 0; layer--) {
    const item = cache.caches[layer], prefix = `l${layer}_`;
    const dResidual = dHidden; // Gradient arriving at the post-MLP residual sum.
    const dMlp = new Float32Array(dResidual.length);
    for (let i = 0; i < dMlp.length; i++) dMlp[i] = dResidual[i] * (item.droppedMlpScale ? item.droppedMlpScale[i] : 1);
    let dFf = linearBackward(item.hidden, rows, f, d, weights[prefix + "w2"], dMlp, grads[prefix + "w2"], grads[prefix + "b2"]);
    for (let i = 0; i < dFf.length; i++) dFf[i] *= geluDerivative(item.hiddenPre[i]);
    const dNorm2 = linearBackward(item.norm2.output, rows, d, f, weights[prefix + "w1"], dFf, grads[prefix + "w1"], grads[prefix + "b1"]);
    const dResidualNorm = layerNormBackward(dNorm2, item.norm2, rows, d, weights[prefix + "g2"], grads[prefix + "g2"], grads[prefix + "n2"]);
    for (let i = 0; i < dResidual.length; i++) dResidual[i] += dResidualNorm[i];
    const dAttentionOut = new Float32Array(dResidual.length);
    for (let i = 0; i < dAttentionOut.length; i++) dAttentionOut[i] = dResidual[i] * (item.droppedAttentionScale ? item.droppedAttentionScale[i] : 1);
    const dAttended = linearBackward(item.attended, rows, d, d, weights[prefix + "wo"], dAttentionOut, grads[prefix + "wo"], grads[prefix + "bo"]);
    const dq = new Float32Array(rows * d), dk = new Float32Array(rows * d), dv = new Float32Array(rows * d), scale = 1 / Math.sqrt(headDim);
    for (let head = 0; head < heads; head++) for (let i = 0; i < rows; i++) {
      const probOffset = (head * rows + i) * rows, weightedDot = new Float32Array(i + 1);
      let expectation = 0;
      for (let j = 0; j <= i; j++) {
        let dot = 0;
        for (let col = 0; col < headDim; col++) {
          const dim = head * headDim + col;
          dot += dAttended[i * d + dim] * item.v[j * d + dim];
          dv[j * d + dim] += item.probabilities[probOffset + j] * item.attentionDropoutScale[probOffset + j] * dAttended[i * d + dim];
        }
        dot *= item.attentionDropoutScale[probOffset + j];
        weightedDot[j] = dot; expectation += dot * item.probabilities[probOffset + j];
      }
      for (let j = 0; j <= i; j++) {
        const ds = item.probabilities[probOffset + j] * (weightedDot[j] - expectation) * scale;
        for (let col = 0; col < headDim; col++) {
          const dim = head * headDim + col;
          dq[i * d + dim] += ds * item.k[j * d + dim];
          dk[j * d + dim] += ds * item.q[i * d + dim];
        }
      }
    }
    const dQInput = linearBackward(item.norm1.output, rows, d, d, weights[prefix + "wq"], dq, grads[prefix + "wq"], grads[prefix + "bq"]);
    const dKInput = linearBackward(item.norm1.output, rows, d, d, weights[prefix + "wk"], dk, grads[prefix + "wk"], grads[prefix + "bk"]);
    const dVInput = linearBackward(item.norm1.output, rows, d, d, weights[prefix + "wv"], dv, grads[prefix + "wv"], grads[prefix + "bv"]);
    const dNorm1 = new Float32Array(rows * d);
    for (let i = 0; i < dNorm1.length; i++) dNorm1[i] = dQInput[i] + dKInput[i] + dVInput[i];
    const dInputNorm = layerNormBackward(dNorm1, item.norm1, rows, d, weights[prefix + "g1"], grads[prefix + "g1"], grads[prefix + "n1"]);
    for (let i = 0; i < dResidual.length; i++) dResidual[i] += dInputNorm[i];
    dHidden = dResidual;
  }
  for (let row = 0; row < rows; row++) {
    const token = tokenIds[row], embeddingOffset = token * d, positionOffset = row * d;
    for (let col = 0; col < d; col++) {
      grads.emb[embeddingOffset + col] += dHidden[positionOffset + col];
      grads.pos[positionOffset + col] += dHidden[positionOffset + col];
    }
  }
}
function crossEntropy(logits, targets, vocabSize, gradientScale = 0) {
  const rows = targets.length, gradient = gradientScale ? new Float32Array(logits.length) : null;
  let loss = 0, correct = 0;
  for (let row = 0; row < rows; row++) {
    const offset = row * vocabSize;
    let max = -Infinity, prediction = 0;
    for (let token = 0; token < vocabSize; token++) if (logits[offset + token] > max) { max = logits[offset + token]; prediction = token; }
    let denominator = 0;
    for (let token = 0; token < vocabSize; token++) denominator += Math.exp(logits[offset + token] - max);
    const target = targets[row], targetProbability = Math.exp(logits[offset + target] - max) / denominator;
    if (!(denominator > 0) || !Number.isFinite(denominator) || !Number.isFinite(targetProbability)) throw new Error("Cross-entropy received invalid logits or probabilities.");
    loss -= Math.log(targetProbability + 1e-9);
    if (prediction === target) correct++;
    if (gradient) for (let token = 0; token < vocabSize; token++) {
      gradient[offset + token] = (Math.exp(logits[offset + token] - max) / denominator - Number(token === target)) * gradientScale;
    }
  }
  return { loss: loss / Math.max(1, rows), accuracy: correct / Math.max(1, rows), gradient };
}
function sampleBatch(sequence, length, batchSize, randomIndex, fixedStart = null) {
  const inputs = [], targets = [], starts = [], maxStart = sequence.length - length - 1;
  if (maxStart < 0) throw new RangeError(`Cannot sample a ${length}-token batch from a ${sequence.length}-token split.`);
  for (let item = 0; item < batchSize; item++) {
    const start = fixedStart === null ? randomIndex(maxStart + 1) : Math.min(maxStart, fixedStart);
    starts.push(start);
    inputs.push(sequence.slice(start, start + length));
    targets.push(sequence.slice(start + 1, start + length + 1));
  }
  return { inputs, targets, starts, batchSize, sequenceLength: length, shape: [batchSize, length] };
}
function evaluateBatch(model, batch) {
  let totalLoss = 0, totalCorrect = 0, totalPositions = 0;
  for (let item = 0; item < batch.batchSize; item++) {
    const output = forward(model, batch.inputs[item], { captureCache: false });
    const result = crossEntropy(output.logits, batch.targets[item], model.config.vocab.length);
    totalLoss += result.loss * batch.sequenceLength;
    totalCorrect += result.accuracy * batch.sequenceLength;
    totalPositions += batch.sequenceLength;
  }
  return { loss: totalLoss / Math.max(1, totalPositions), accuracy: totalCorrect / Math.max(1, totalPositions), positions: totalPositions };
}
function clipGradients(gradients, maxNorm = 1) {
  let normSquared = 0;
  for (const values of Object.values(gradients)) for (const value of values) normSquared += value * value;
  const norm = Math.sqrt(normSquared), scale = norm > maxNorm ? maxNorm / norm : 1;
  if (scale < 1) for (const values of Object.values(gradients)) for (let i = 0; i < values.length; i++) values[i] *= scale;
  return { norm, scale, clipped: scale < 1 };
}
function learningRateAt(step, totalSteps, maxLearningRate, warmupFraction = 0.05, minimumRatio = 0.1) {
  const warmupSteps = Math.max(1, Math.ceil(totalSteps * warmupFraction));
  if (step <= warmupSteps) return maxLearningRate * step / warmupSteps;
  const progress = Math.max(0, Math.min(1, (step - warmupSteps) / Math.max(1, totalSteps - warmupSteps)));
  return maxLearningRate * (minimumRatio + (1 - minimumRatio) * 0.5 * (1 + Math.cos(Math.PI * progress)));
}
function shouldDecay(name) {
  return name === "wo" || /^l\d+_w(?:q|k|v|o|1|2)$/.test(name);
}
function applyAdamW(weights, gradients, moments, variances, step, { learningRate = 0.0003, weightDecay = 0.01 } = {}) {
  const b1 = 0.9, b2 = 0.999, correction1 = 1 - Math.pow(b1, step), correction2 = 1 - Math.pow(b2, step);
  for (const name of Object.keys(weights)) {
    const weight = weights[name], gradient = gradients[name], moment = moments[name], variance = variances[name], decay = shouldDecay(name) ? weightDecay : 0;
    for (let i = 0; i < weight.length; i++) {
      const grad = gradient[i];
      moment[i] = b1 * moment[i] + (1 - b1) * grad;
      variance[i] = b2 * variance[i] + (1 - b2) * grad * grad;
      const update = moment[i] / correction1 / (Math.sqrt(variance[i] / correction2) + 1e-8);
      weight[i] = weight[i] * (1 - learningRate * decay) - learningRate * update;
    }
  }
}
function makeCheckpoint({ config, kind, vocab, tokens, rawTokenCount, train, losses, validationLoss, validationAccuracy, weights, old, totalTokensProcessed, trainingMs, throughput, bestStep, optimizerStep, dropoutProbability, gradientClip }) {
  const occurring = new Set(tokens);
  const trainedVocabSize = vocab.filter((token, index) => index >= 3 && occurring.has(token)).length;
  const prunedVocabSize = Math.max(0, vocab.length - 3 - trainedVocabSize);
  const isTextToken = (token) => !SPECIAL_TOKENS.includes(token) && !["<unk>", "<bos>", "<eos>"].includes(token);
  const usableCorpusTokens = tokens.reduce((sum, token) => sum + Number(isTextToken(token)), 0);
  const usableTrainingTokens = tokens.slice(0, train.length).reduce((sum, token) => sum + Number(isTextToken(token)), 0);
  const usableValidationTokens = tokens.slice(train.length).reduce((sum, token) => sum + Number(isTextToken(token)), 0);
  return {
    ...config, architecture: config.architecture, tokenizer: kind === "code" ? "code-aware-v1 (case, indentation, newlines kept)" : "word-tokenizer-v2",
    specialTokens: SPECIAL_TOKENS, vocab, trainedVocabSize, prunedVocabSize,
    corpusTokens: tokens.length, usableCorpusTokens, usableTrainingTokens, usableValidationTokens, discardedTokenCount: Math.max(0, rawTokenCount - tokens.length), trainedTokens: train.length, validationTokens: Math.max(0, tokens.length - train.length),
    losses: [...(old?.losses || []), ...losses], validationLoss, validationPerplexity: Math.exp(Math.min(20, validationLoss)), validationAccuracy,
    toolTagAccuracy: null, epochs: (old?.epochs || 0) + losses.length, parameters: Object.values(weights).reduce((sum, values) => sum + values.length, 0),
    tokensProcessed: (old?.tokensProcessed || 0) + totalTokensProcessed, trainingMs, throughput,
    optimizer: "AdamW", optimizerStep, learningRateSchedule: "5% linear warmup + cosine decay to 10%", bestStep,
    dropout: dropoutProbability, gradientClipNorm: gradientClip, backend: ACTIVE_BACKEND, trainedAt: new Date().toISOString(), weights: saveWeights(weights)
  };
}
export async function trainTransformer(text, {
  epochs = 1, batchSize = CONFIG.batchSize, maxSamples = 16, sequenceLength = CONFIG.trainingSequenceLength,
  targetValidationLoss = null, seedWords = [], config = CONFIG, tokenizerKind = null,
  onProgress = () => {}, onCheckpoint = async () => {}, resumeCheckpoint = null, learningRate = 0.0003,
  gradientClip = 1, weightDecay = 0.01, dropoutProbability = 0.1, evalInterval = 100, evalBatches = 8,
  warmupFraction = 0.05, minimumLearningRateRatio = 0.1, debugOverfit = false, debugSteps = 100
} = {}) {
  ACTIVE_BACKEND = "pure-js-cpu";
  const kind = tokenizerKind || (isCodeCheckpoint(resumeCheckpoint) ? "code" : "word");
  const rawTokens = (kind === "code" ? tokenizeCode : tokenize)(text);
  if (rawTokens.length < 20) throw new Error("Training needs at least 20 tokens to make a train/validation split.");
  const old = resumeCheckpoint?.architecture === config.architecture ? resumeCheckpoint : null;
  const { vocab, ids } = makeVocab(rawTokens, config.vocabLimit, [...(old?.vocab || []), ...seedWords], kind !== "code");
  const tokens = rawTokens.filter((token) => ids.has(token) && ids.get(token) !== 0);
  const discardedTokenCount = rawTokens.length - tokens.length;
  if (tokens.length < 20) throw new Error(`Training stopped: only ${tokens.length} usable tokens remain after discarding ${discardedTokenCount.toLocaleString()} tokens missing from the active vocabulary. Add more varied source text or reduce the vocabulary pressure.`);
  const sequence = new Int32Array(tokens.length);
  for (let i = 0; i < tokens.length; i++) sequence[i] = ids.get(tokens[i]) ?? 0;
  const split = Math.floor(sequence.length * 0.9);
  const train = sequence.slice(0, split), validation = sequence.slice(split);
  const desiredLength = Math.max(2, Math.floor(Number(sequenceLength) || config.trainingSequenceLength));
  const batchCount = Math.max(1, Math.min(64, Math.floor(Number(batchSize) || 1)));
  // Bound the two cached attention matrices (probabilities + dropout multipliers)
  // so long-context CPU training stays below a conservative activation budget.
  const activationBudgetBytes = 256 * 1024 * 1024;
  const attentionBytesPerPositionSquared = config.layers * config.heads * 2 * Float32Array.BYTES_PER_ELEMENT * batchCount;
  const safeSequenceLength = Math.floor(Math.sqrt(activationBudgetBytes / Math.max(1, attentionBytesPerPositionSquared)));
  const trainLength = Math.min(config.contextLength, desiredLength, safeSequenceLength, train.length - 1, validation.length - 1);
  if (trainLength < 2) throw new Error("The validation split is too small for next-token training.");
  const stepsPerEpoch = debugOverfit ? Math.max(1, Math.floor(debugSteps)) : Math.max(1, Math.min(10000, Math.floor(Number(maxSamples) || 16)));
  const requestedEpochs = debugOverfit ? 1 : Math.max(1, Math.min(200, Math.floor(Number(epochs) || 1)));
  const totalSteps = stepsPerEpoch * requestedEpochs;
  const model = { weights: newWeights(vocab.length, config), config: { ...config, vocab }, dispose() {} };
  if (old?.vocab?.length) {
    const oldIds = new Map(old.vocab.map((token, index) => [token, index]));
    for (let row = 0; row < vocab.length; row++) {
      const oldRow = oldIds.get(vocab[row]);
      if (oldRow !== undefined) for (let col = 0; col < config.dModel; col++) model.weights.emb[row * config.dModel + col] = old.weights.emb[oldRow * config.dModel + col];
    }
    for (const [name, values] of Object.entries(model.weights)) {
      if (name === "emb" || name === "wo" || name === "bo") continue;
      const previous = old.weights[name];
      if (previous?.length === values.length) values.set(previous);
    }
    for (let feature = 0; feature < config.dModel; feature++) for (let token = 0; token < vocab.length; token++) {
      const oldToken = oldIds.get(vocab[token]);
      if (oldToken !== undefined) model.weights.wo[feature * vocab.length + token] = old.weights.wo[feature * old.vocab.length + oldToken];
    }
    for (let token = 0; token < vocab.length; token++) { const oldToken = oldIds.get(vocab[token]); if (oldToken !== undefined) model.weights.bo[token] = old.weights.bo[oldToken]; }
  }
  const moments = Object.create(null), variances = Object.create(null);
  for (const [name, values] of Object.entries(model.weights)) { moments[name] = new Float32Array(values.length); variances[name] = new Float32Array(values.length); }
  let randomState = 0x5eed1234;
  const randIndex = (limit) => { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState % Math.max(1, limit); };
  const randomStart = (limit) => randIndex(limit);
  const evaluationSequenceLength = Math.min(trainLength, validation.length - 1);
  const initialFixedBatch = sampleBatch(train, trainLength, 1, (limit) => 0, 0);
  const initialOverfitLoss = evaluateBatch(model, initialFixedBatch).loss;
  onProgress({ phase: "initialized", step: 0, totalSteps, initialLoss: initialOverfitLoss, uniformBaselineLoss: Math.log(vocab.length), vocabularySize: vocab.length, trainTokens: train.length, validationTokens: validation.length, batchSize: batchCount, requestedSequenceLength: desiredLength, trainingSequenceLength: trainLength, sequenceLengthCapped: trainLength < desiredLength, attentionActivationBudgetBytes: activationBudgetBytes, backend: ACTIVE_BACKEND });
  const losses = [], startedAt = Date.now(), startedPerf = performance.now();
  let totalTokensProcessed = 0, optimizerStep = 0, bestStep = 0, bestValidationLoss = Infinity, bestCheckpoint = null;
  let finalValidationLoss = null, finalValidationAccuracy = null, lastGradientNorm = 0;
  const maxLR = debugOverfit ? Math.max(learningRate, 0.003) : learningRate;
  const trainDropout = debugOverfit ? 0 : Math.max(0, Math.min(0.5, Number(dropoutProbability)));
  const actualEvalInterval = Math.max(1, Math.floor(Number(evalInterval) || 100));
  const targetLoss = targetValidationLoss === null || targetValidationLoss === undefined ? null : Number(targetValidationLoss);
  const hasTargetLoss = Number.isFinite(targetLoss);
  const validate = () => {
    let loss = 0, accuracy = 0, positions = 0;
    for (let index = 0; index < Math.max(1, Math.floor(evalBatches)); index++) {
      const batch = sampleBatch(validation, evaluationSequenceLength, batchCount, randomStart);
      const result = evaluateBatch(model, batch);
      loss += result.loss * result.positions; accuracy += result.accuracy * result.positions; positions += result.positions;
    }
    return { loss: loss / Math.max(1, positions), accuracy: accuracy / Math.max(1, positions), positions };
  };
  const saveBest = async (epoch, epochTrainLoss, validationResult) => {
    finalValidationLoss = validationResult.loss;
    finalValidationAccuracy = validationResult.accuracy;
    if (validationResult.loss < bestValidationLoss) {
      bestValidationLoss = validationResult.loss;
      bestStep = optimizerStep;
      const elapsed = Math.max(1, Date.now() - startedAt), throughput = Math.round(totalTokensProcessed / (elapsed / 1000));
      bestCheckpoint = makeCheckpoint({ config, kind, vocab, tokens, rawTokenCount: rawTokens.length, train, losses, validationLoss: bestValidationLoss, validationAccuracy: finalValidationAccuracy, weights: model.weights, old, totalTokensProcessed, trainingMs: elapsed, throughput, bestStep, optimizerStep, dropoutProbability: trainDropout, gradientClip });
      await onCheckpoint({ checkpoint: bestCheckpoint, validationLoss: bestValidationLoss, step: optimizerStep, epoch });
    }
    onProgress({ epoch, epochs: requestedEpochs, step: optimizerStep, totalSteps, trainLoss: epochTrainLoss, validationLoss: finalValidationLoss, validationPerplexity: Math.exp(Math.min(20, finalValidationLoss)), validationAccuracy: finalValidationAccuracy, learningRate: learningRateAt(Math.max(1, optimizerStep), totalSteps, maxLR, warmupFraction, minimumLearningRateRatio), gradientNorm: lastGradientNorm, batchSize: batchCount, trainingSequenceLength: trainLength, evaluatedPositions: validationResult.positions, backend: ACTIVE_BACKEND, bestStep });
  };
  for (let epoch = 1; epoch <= requestedEpochs; epoch++) {
    let epochLoss = 0, seenPositions = 0;
    for (let localStep = 0; localStep < stepsPerEpoch; localStep++) {
      const batch = sampleBatch(train, trainLength, batchCount, randomStart, debugOverfit ? 0 : null);
      const activations = [], crossEntropies = [];
      for (let item = 0; item < batch.batchSize; item++) {
        const output = forward(model, batch.inputs[item], { training: trainDropout > 0, dropoutProbability: trainDropout });
        const ce = crossEntropy(output.logits, batch.targets[item], vocab.length, 1 / (batch.batchSize * trainLength));
        activations.push({ cache: output.cache, gradient: ce.gradient, input: batch.inputs[item] });
        crossEntropies.push(ce.loss);
      }
      const batchLoss = crossEntropies.reduce((sum, value) => sum + value, 0) / batch.batchSize;
      // Clear all parameter gradients after the forward/loss pass, before chain-rule accumulation.
      const gradients = emptyGradients(model.weights);
      for (const sample of activations) backward(model, sample.cache, sample.gradient, gradients, sample.input);
      const clipped = clipGradients(gradients, gradientClip);
      lastGradientNorm = clipped.norm;
      const currentStep = optimizerStep + 1;
      const lr = learningRateAt(currentStep, totalSteps, maxLR, warmupFraction, minimumLearningRateRatio);
      applyAdamW(model.weights, gradients, moments, variances, currentStep, { learningRate: lr, weightDecay });
      optimizerStep = currentStep;
      epochLoss += batchLoss * batch.batchSize * trainLength;
      seenPositions += batch.batchSize * trainLength;
      totalTokensProcessed += batch.batchSize * trainLength;
      if (!debugOverfit && optimizerStep % actualEvalInterval === 0) await saveBest(epoch, epochLoss / Math.max(1, seenPositions), validate());
      if (hasTargetLoss && optimizerStep % actualEvalInterval === 0 && bestValidationLoss <= targetLoss) break;
    }
    const trainLoss = epochLoss / Math.max(1, seenPositions);
    losses.push(trainLoss);
    await saveBest(epoch, trainLoss, validate());
    if (hasTargetLoss && bestValidationLoss <= targetLoss) break;
  }
  const finalOverfitLoss = evaluateBatch(model, initialFixedBatch).loss;
  const trainingMs = Date.now() - startedAt, throughput = Math.round(totalTokensProcessed / Math.max(0.001, trainingMs / 1000));
  const checkpoint = bestCheckpoint || makeCheckpoint({ config, kind, vocab, tokens, rawTokenCount: rawTokens.length, train, losses, validationLoss: finalValidationLoss, validationAccuracy: finalValidationAccuracy, weights: model.weights, old, totalTokensProcessed, trainingMs, throughput, bestStep, optimizerStep, dropoutProbability: trainDropout, gradientClip });
  checkpoint.trainingMs = trainingMs;
  checkpoint.throughput = throughput;
  checkpoint.tokensProcessed = (old?.tokensProcessed || 0) + totalTokensProcessed;
  checkpoint.losses = [...(old?.losses || []), ...losses];
  checkpoint.bestStep = bestStep;
  checkpoint.learningRateSchedule = "5% linear warmup + cosine decay to 10%";
  checkpoint.batchSize = batchCount;
  checkpoint.trainingSequenceLength = trainLength;
  const debug = debugOverfit ? { steps: optimizerStep, batchSize: 1, sequenceLength: trainLength, initialFixedBatchLoss: initialOverfitLoss, finalFixedBatchLoss: finalOverfitLoss, passed: finalOverfitLoss < initialOverfitLoss && finalOverfitLoss < 0.1 } : null;
  return { checkpoint, trainingMs, tokensProcessed: totalTokensProcessed, usableTokens: checkpoint.usableCorpusTokens, discardedTokens: discardedTokenCount, throughput, backend: ACTIVE_BACKEND, initialLoss: initialOverfitLoss, uniformBaselineLoss: Math.log(vocab.length), gradientNorm: lastGradientNorm, bestStep, debug };
}
export async function loadTransformer(checkpoint) {
  const model = modelFromCheckpoint(checkpoint);
  if (!model) throw new Error(`Checkpoint architecture is not ${CONFIG.architecture}.`);
  ACTIVE_BACKEND = "pure-js-cpu";
  return model;
}
export function nextTransformerToken(model, checkpoint, context, {
  temperature = 0.8, topK = 40, topP = 0.9, repetitionPenalty = 1.12, recentTokens = [],
  allowedTokens = null, trace = null
} = {}) {
  const ids = new Map(checkpoint.vocab.map((token, index) => [token, index]));
  const tokens = context.map((token) => ids.get(token) ?? 0).slice(-checkpoint.contextLength);
  if (!tokens.length) tokens.push(1);
  const output = forward(model, tokens, { captureCache: false }), d = checkpoint.dModel, vocabSize = checkpoint.vocab.length, row = tokens.length - 1, offset = row * vocabSize;
  const logits = Array.from(output.logits.slice(offset, offset + vocabSize));
  const recent = new Set(recentTokens.slice(-128));
  for (let i = 0; i < logits.length; i++) {
    const token = checkpoint.vocab[i];
    if (allowedTokens && !allowedTokens.has(token)) logits[i] = -Infinity;
    if (recent.has(token) && repetitionPenalty > 1) logits[i] = logits[i] >= 0 ? logits[i] / repetitionPenalty : logits[i] * repetitionPenalty;
  }
  const ranked = logits.map((value, index) => [index, value]).sort((a, b) => b[1] - a[1]).slice(0, Math.max(1, Math.floor(topK)));
  const temp = Math.max(0.1, Math.min(2, Number(temperature) || 0.8));
  const max = ranked[0]?.[1] ?? 0;
  const scaled = ranked.map(([index, value]) => [index, Math.exp((value - max) / temp)]);
  const total = scaled.reduce((sum, item) => sum + item[1], 0), nucleus = Math.max(0.01, Math.min(1, Number(topP) || 0.9));
  let cumulative = 0, keep = scaled.length;
  for (let i = 0; i < scaled.length; i++) { cumulative += scaled[i][1] / Math.max(1e-12, total); if (cumulative >= nucleus) { keep = i + 1; break; } }
  const survivors = scaled.slice(0, keep), survivorTotal = survivors.reduce((sum, item) => sum + item[1], 0);
  let draw = random() * survivorTotal, chosen = survivors[0]?.[0] ?? 0;
  for (const [index, probability] of survivors) { draw -= probability; if (draw <= 0) { chosen = index; break; } }
  if (trace) trace.top = survivors.slice(0, 8).map(([index, probability]) => ({ token: checkpoint.vocab[index], probability: probability / Math.max(1e-12, survivorTotal) }));
  return checkpoint.vocab[chosen] || "<eos>";
}
