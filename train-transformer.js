import { readFile, writeFile, mkdir, rename } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { CONFIG, trainTransformer } from "./transformer.js";

const root = fileURLToPath(new URL(".", import.meta.url));
const dataDir = join(root, "training-data"), checkpointDir = join(root, "checkpoints");
const domain = (process.env.NEXUS_DOMAIN || "talking").toLowerCase();
const debugOverfit = process.env.NEXUS_DEBUG_OVERFIT === "1";
const dialogueFocus = domain === "talking" && process.env.NEXUS_TALKING_FOCUS === "1";
const files = domain === "scripting"
  ? ["scripting.txt", "scripting-expanded.txt", "scripting-practice.txt", "scripting-online.txt"]
  : domain === "files"
    ? ["files.txt", "files-expanded.txt", "files-online.txt"]
    : dialogueFocus
      ? ["talking.txt", "talking-conversation.txt", "talking-dialogue.txt"]
      : ["talking.txt", "talking-conversation.txt", "talking-dialogue.txt", "talking-online.txt"];

let corpus = "";
for (const file of files) { try { corpus += `\n${await readFile(join(dataDir, file), "utf8")}`; } catch {} }
if (!corpus.trim()) throw new Error("No training corpus found.");
corpus = domain === "scripting" ? `<|code|>\n${corpus}\n<|/code|>`
  : domain === "files" ? `<|make_file|><|file|>\n${corpus}\n<|/file|><|/make_file|>`
    : `<|assistant|>\n${corpus}`;

let modelConfig = CONFIG;
if (process.env.NEXUS_CONFIG) modelConfig = JSON.parse(await readFile(join(root, "model-configs", process.env.NEXUS_CONFIG), "utf8"));
const configTag = process.env.NEXUS_CONFIG ? `${domain}-${modelConfig.parameters || `${modelConfig.dModel}d${modelConfig.layers}l`}` : `${domain}-pure`;
const checkpointName = debugOverfit ? "transformer-debug-overfit.json" : `transformer-${configTag}.json`;
const checkpointPath = join(checkpointDir, checkpointName);
const datasetHash = await hash(corpus);
let oldCheckpoint = null;
try { oldCheckpoint = JSON.parse(await readFile(checkpointPath, "utf8")); } catch {}
if (!debugOverfit && oldCheckpoint?.datasetHash === datasetHash && process.env.NEXUS_RESUME !== "1") {
  console.log("Dataset hash unchanged; no duplicate training performed. Set NEXUS_RESUME=1 to continue optimization from saved weights.");
  process.exit(0);
}
const resume = !debugOverfit && process.env.NEXUS_RESUME === "1" ? oldCheckpoint : null;
const epochs = Math.max(1, Math.min(200, Number(process.env.NEXUS_EPOCHS) || 1));
const sequenceLength = debugOverfit ? 32 : Math.max(2, Math.min(modelConfig.contextLength, Number(process.env.NEXUS_TRAIN_SEQUENCE_LENGTH) || modelConfig.trainingSequenceLength || 64));
const samples = debugOverfit ? 100 : Math.max(1, Math.min(10000, Math.floor(Number(process.env.NEXUS_SAMPLES) || 16)));
const batchSize = debugOverfit ? 1 : Math.max(1, Math.min(8, Math.floor(Number(process.env.NEXUS_BATCH_SIZE) || modelConfig.batchSize || 2)));
const target = Number(process.env.NEXUS_TARGET_VALIDATION_LOSS);
const maxLR = Math.max(0.000001, Math.min(0.01, Number(process.env.NEXUS_LEARNING_RATE) || 0.0003));
const result = await trainTransformer(corpus, {
  epochs, maxSamples: samples, batchSize, sequenceLength,
  targetValidationLoss: Number.isFinite(target) ? target : null,
  tokenizerKind: domain === "scripting" ? "code" : "word", config: modelConfig, resumeCheckpoint: resume,
  learningRate: maxLR,
  gradientClip: Math.max(0.1, Math.min(10, Number(process.env.NEXUS_GRADIENT_CLIP) || 1)),
  weightDecay: 0.01, dropoutProbability: 0.1,
  evalInterval: Math.max(1, Math.floor(Number(process.env.NEXUS_EVAL_INTERVAL) || 100)),
  evalBatches: Math.max(1, Math.min(64, Math.floor(Number(process.env.NEXUS_EVAL_BATCHES) || 8))),
  debugOverfit, debugSteps: 100,
  onProgress: (metric) => console.log(JSON.stringify(metric)),
  onCheckpoint: async ({ checkpoint }) => {
    checkpoint.datasetHash = datasetHash;
    checkpoint.corpusBytes = Buffer.byteLength(corpus);
    if (!debugOverfit) await saveAtomic(checkpointPath, JSON.stringify(checkpoint));
    console.log(JSON.stringify({ event: debugOverfit ? "best-debug-weights" : "best-checkpoint-saved", validationLoss: checkpoint.validationLoss, step: checkpoint.bestStep, path: debugOverfit ? "not saved (sanity run)" : checkpointName }));
  }
});

result.checkpoint.datasetHash = datasetHash;
result.checkpoint.corpusBytes = Buffer.byteLength(corpus);
await mkdir(checkpointDir, { recursive: true });
if (!debugOverfit) await saveAtomic(checkpointPath, JSON.stringify(result.checkpoint));
const metrics = {
  ...result, checkpoint: undefined, architecture: result.checkpoint.architecture,
  parameters: result.checkpoint.parameters, vocabularySize: result.checkpoint.vocab.length,
  contextLength: result.checkpoint.contextLength, trainingTokens: result.checkpoint.trainedTokens,
  validationTokens: result.checkpoint.validationTokens, validationLoss: result.checkpoint.validationLoss,
  validationPerplexity: result.checkpoint.validationPerplexity, validationAccuracy: result.checkpoint.validationAccuracy,
  optimizer: result.checkpoint.optimizer, optimizerStep: result.checkpoint.optimizerStep,
  bestStep: result.checkpoint.bestStep, memoryBytes: process.memoryUsage().rss,
  debugOverfit, checkpointPath: debugOverfit ? "not saved (sanity run)" : checkpointName
};
await writeFile(join(checkpointDir, "latest-metrics.json"), JSON.stringify(metrics, null, 2));
console.log(JSON.stringify(metrics, null, 2));

async function hash(text) { const { createHash } = await import("node:crypto"); return createHash("sha256").update(text).digest("hex"); }
async function saveAtomic(path, contents) { const temp = `${path}.tmp`; await writeFile(temp, contents); await rename(temp, path); }
