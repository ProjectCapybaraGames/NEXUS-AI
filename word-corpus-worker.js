import { parentPort, workerData } from "node:worker_threads";

const sentences = String(workerData.text || "")
  .split(/(?<=[.!?])\s+|\r?\n+/)
  .map((sentence) => sentence.replace(/\s+/g, " ").trim())
  .filter((sentence) => sentence.length >= 24 && sentence.length <= 360);

parentPort.postMessage(sentences);
