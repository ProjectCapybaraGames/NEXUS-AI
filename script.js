const GOOGLE_CLIENT_ID = "299137835239-efsf0tb3oolbf92n4412ar0r1rsn78o4.apps.googleusercontent.com";
const form = document.querySelector("#chat-form");
const input = document.querySelector("#prompt");
const messages = document.querySelector("#messages");
const welcome = document.querySelector("#welcome");
const sendButton = document.querySelector("#send-button");
const fileInput = document.querySelector("#file-input");
const attachment = document.querySelector("#attachment");
const filenameInput = document.querySelector("#filename");
const levels = ["Low", "Medium", "Long", "High", "Extra high", "Extremely high"];
const trainingTokens = { Low: 1024, Medium: 10000, Long: 50000, High: 250000, "Extra high": 1000000, "Extremely high": 10000000 };
const testTokens = { Low: 128, Medium: 512, Long: 2048, High: 8192, "Extra high": 32768, "Extremely high": 65536 };
const bridgeWordTargets = { Low: 500, Medium: 650, Long: 800, High: 950, "Extra high": 1200, "Extremely high": 1500 };
const bridgeTestCounts = { Low: 3, Medium: 5, Long: 8, High: 12, "Extra high": 20, "Extremely high": 50 };

let history = [];
let attachedFiles = [];
let testCategory = null;
let testAmount = 1;
let lastTestPrompt = "";
let devTicket = null;
let trainCategory = null;
let userProfile = null;
let activeChatId = makeId();
let chatSearchTerm = "";
let selectedModel = "Nexus 1.0";
let codeEffort = "Medium";
let personality = "";
let chess = null;
let brainImageUrl = null;
let brainZoom = 1;
let neuralProcessing = false;
let brainAnimationFrame = 0;
let brainAnimationStartedAt = 0;
let bridgeQuizSession = null;
const feedbackStorageKey = "nexus-response-feedback-v2";
const themeStorageKey = "nexus-theme";
const codePlanKey = "nexus-code-plan-v1";
const codeUsageKey = "nexus-code-usage-v1";
const codePlans = { Free: { multiplier: 1, monthly: 1_000_000, dailyBonus: 0 }, Pro: { multiplier: 2, monthly: 2_000_000, dailyBonus: 0 }, Max: { multiplier: 4, monthly: 4_000_000, dailyBonus: 0 }, Ultra: { multiplier: 8, monthly: 8_000_000, dailyBonus: 5_000_000 } };
try { localStorage.removeItem("nexus-response-feedback-v1"); } catch {}
try {
  const savedModel = localStorage.getItem("nexus-model-choice");
  selectedModel = ["Nexus 1.0", "Nexus 1.1", "Nexus Minis", "Nexus Code"].includes(savedModel) ? savedModel : "Nexus 1.0";
  const savedEffort = localStorage.getItem("nexus-code-effort");
  codeEffort = ["Low", "Medium", "High", "Ultra"].includes(savedEffort) ? savedEffort : "Medium";
} catch {}
function setSelectedModel(value) {
  selectedModel = ["Nexus 1.0", "Nexus 1.1", "Nexus Minis", "Nexus Code"].includes(value) ? value : "Nexus 1.0";
  document.querySelector("#current-model-label").textContent = selectedModel;
  document.querySelectorAll(".model-card[data-model]").forEach((card) => card.setAttribute("aria-pressed", String(card.dataset.model === selectedModel)));
  document.querySelector("#code-effort-panel").hidden = selectedModel !== "Nexus Code";
  try { localStorage.setItem("nexus-model-choice", selectedModel); } catch {}
}
setSelectedModel(selectedModel);
document.querySelector("#models-open").addEventListener("click", () => openModal("models-modal"));
document.querySelector("#models-open-sidebar").addEventListener("click", () => { document.querySelector("#sidebar").classList.remove("open"); openModal("models-modal"); });
document.querySelectorAll(".model-card[data-model]").forEach((card) => card.addEventListener("click", () => {
  const needed = modelPlanNeed(card.dataset.model);
  if (needed && !planAllows(needed)) { planToast(lockedText(card.dataset.model, needed)); return; }
  setSelectedModel(card.dataset.model); if (card.dataset.model !== "Nexus Code") closeModal("models-modal"); }));
document.querySelector("#use-code-model").addEventListener("click", () => closeModal("models-modal"));
document.querySelector("#code-effort").value = codeEffort;
document.querySelector("#code-effort").addEventListener("change", (event) => {
  codeEffort = ["Low", "Medium", "High", "Ultra"].includes(event.target.value) ? event.target.value : "Medium";
  try { localStorage.setItem("nexus-code-effort", codeEffort); } catch {}
});
function savedTheme() { try { return localStorage.getItem(themeStorageKey) || "dark"; } catch { return "dark"; } }
function applyTheme(preference = "dark") {
  const value = preference === "system" ? (window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark") : preference;
  document.body.dataset.theme = ["dark", "light", "midnight"].includes(value) ? value : "dark";
}
applyTheme(savedTheme());
window.matchMedia?.("(prefers-color-scheme: light)").addEventListener?.("change", () => {
  if (savedTheme() === "system") applyTheme("system");
});

for (const id of ["train-level", "test-level"]) {
  const select = document.querySelector(`#${id}`);
  levels.forEach((level) => { const option = document.createElement("option"); option.value = level; option.textContent = level; select.append(option); });
}

function makeId() { return globalThis.crypto?.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`; }
function escapeXml(value) { return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&apos;" })[char]); }
function isLiveSearchRequest(text) { return /\b(search (?:the )?(?:web|internet)|look up|browse|latest|current|recent|today|this week|news|weather|stock price|exchange rate|newest|as of|what is|who is|where is|when did|how does|how do|define|explain)\b/i.test(text); }
function detectFileRequest(text) {
  if (!/\b(?:create|make|write|generate|build|edit|update|convert|save|put|need)\b/i.test(text)) return null;
  const attachedEdit = attachedFiles.length > 0 && /\b(?:edit|update|convert|fix|rewrite|refactor|change|modify|clean up)\b/i.test(text);
  if (!attachedEdit && !/\b(?:file|script|spreadsheet|document|presentation|pdf|docx|xlsx|pptx|html page|website|javascript|python|lua|json|csv|markdown)\b/i.test(text)) return null;
  const explicit = text.match(/\.(txt|md|markdown|html|htm|css|js|mjs|cjs|lua|py|json|csv|xml|yml|yaml|toml|ini|log|ts|tsx|jsx|pdf|docx|xlsx|pptx)\b/i)?.[1]?.toLowerCase();
  const unsupported = explicit && ["pdf", "docx", "xlsx", "pptx"].includes(explicit) ? explicit : /\bpdf\b/i.test(text) ? "pdf" : /\bdocx\b/i.test(text) ? "docx" : /\bxlsx\b/i.test(text) ? "xlsx" : /\bpptx\b|\bpresentation\b/i.test(text) ? "pptx" : null;
  if (unsupported) return { extension: unsupported, supported: false };
  const sourceExtension = attachedFiles[0]?.name.match(/\.([a-z0-9]+)$/i)?.[1]?.toLowerCase();
  const extension = explicit || (attachedEdit && sourceExtension) || (/\bpython\b|\.py\b/i.test(text) ? "py" : /\blua\b/i.test(text) ? "lua" : /\bjavascript\b|\bjs\b|\bscript\b/i.test(text) ? "js" : /\bhtml\b|\bwebsite\b|\bweb page\b/i.test(text) ? "html" : /\bcss\b/i.test(text) ? "css" : /\bjson\b/i.test(text) ? "json" : /\bcsv\b|\bspreadsheet\b/i.test(text) ? "csv" : /\bmarkdown\b/i.test(text) ? "md" : "txt");
  return { extension: extension === "markdown" ? "md" : extension === "htm" ? "html" : extension, supported: true };
}
function readResponseFeedback() {
  try { const records = JSON.parse(localStorage.getItem(feedbackStorageKey) || "[]"); return Array.isArray(records) ? records : []; }
  catch { return []; }
}

function accountStorageSuffix() { return userProfile?.sub ? String(userProfile.sub) : "local"; }
function activePlan() {
  try { const saved = localStorage.getItem(`${codePlanKey}:${accountStorageSuffix()}`); return Object.hasOwn(codePlans, saved) ? saved : "Free"; }
  catch { return "Free"; }
}
function readCodeUsage() {
  const now = new Date(), month = now.toISOString().slice(0, 7), day = now.toISOString().slice(0, 10);
  const key = `${codeUsageKey}:${accountStorageSuffix()}`;
  let state = { month, monthUsed: 0, day, dailyBonusUsed: 0 };
  try { state = { ...state, ...(JSON.parse(localStorage.getItem(key) || "{}")) }; } catch {}
  if (state.month !== month) Object.assign(state, { month, monthUsed: 0 });
  if (state.day !== day) Object.assign(state, { day, dailyBonusUsed: 0 });
  try { localStorage.setItem(key, JSON.stringify(state)); } catch {}
  return state;
}
function codeAvailableTokens(plan = activePlan(), state = readCodeUsage()) {
  const limits = codePlans[plan] || codePlans.Free;
  return Math.max(0, limits.monthly - state.monthUsed) + Math.max(0, limits.dailyBonus - state.dailyBonusUsed);
}
function tokenLabel(value) { return `${Math.max(0, Math.floor(Number(value) || 0)).toLocaleString()} tokens`; }
function estimateCodeRequest(prompt, effort = codeEffort) {
  const inputTokens = (String(prompt).match(/[A-Za-z_$][\w$]*|\d+|[^\s]/g) || []).length;
  const outputBudget = { Low: 2_000, Medium: 8_000, High: 20_000, Ultra: 36_000 }[effort] || 8_000;
  return inputTokens + outputBudget;
}
function isCodeTaskRequest(text) {
  const codeRelated = /\b(?:javascript|\bjs\b|lua|node|coding|code|script|function|program|debug|bug)\b/i.test(text);
  return codeRelated && /\b(?:write|make|create|build|generate|debug|fix|edit|refactor)\b/i.test(text);
}
function renderCodeUsageSettings() {
  const root = document.querySelector("#code-usage-summary");
  if (!root) return;
  const plan = activePlan(), limits = codePlans[plan], usage = readCodeUsage();
  const monthlyRemaining = Math.max(0, limits.monthly - usage.monthUsed);
  const dailyRemaining = Math.max(0, limits.dailyBonus - usage.dailyBonusUsed);
  const percent = Math.min(100, limits.monthly ? usage.monthUsed / limits.monthly * 100 : 0);
  root.replaceChildren();
  const headline = document.createElement("strong"); headline.textContent = `${plan} plan · Free for testing`;
  const month = document.createElement("span"); month.textContent = `This month: ${tokenLabel(usage.monthUsed)} used · ${tokenLabel(monthlyRemaining)} of ${tokenLabel(limits.monthly)} remaining`;
  const meter = document.createElement("div"); meter.className = "usage-meter"; meter.setAttribute("role", "progressbar"); meter.setAttribute("aria-valuenow", String(Math.round(percent))); meter.setAttribute("aria-valuemin", "0"); meter.setAttribute("aria-valuemax", "100");
  const fill = document.createElement("i"); fill.style.width = `${percent}%`; meter.append(fill);
  root.append(headline, month, meter);
  if (plan === "Ultra") { const bonus = document.createElement("span"); bonus.textContent = `Ultra daily bonus: ${tokenLabel(usage.dailyBonusUsed)} used · ${tokenLabel(dailyRemaining)} of 5,000,000 remaining today`; root.append(bonus); }
  document.querySelectorAll("[data-plan-card]").forEach((card) => card.classList.toggle("selected", card.dataset.planCard === plan));
  document.querySelectorAll("[data-select-plan]").forEach((button) => { button.textContent = button.dataset.selectPlan === plan ? "Current plan" : `Choose ${button.dataset.selectPlan}`; });
}
function canStartCodeRequest(prompt, effort = codeEffort) {
  const plan = activePlan(), usage = readCodeUsage(), available = codeAvailableTokens(plan, usage), estimate = estimateCodeRequest(prompt, effort);
  if (available >= estimate) return true;
  addMessage(`Nexus Code has ${tokenLabel(available)} left in this testing allowance, but this request may need about ${tokenLabel(estimate)}. Open Settings → Upgrade Plan to choose a larger free testing limit.`, "assistant");
  return false;
}
function recordCodeUsage(tokens) {
  const plan = activePlan(), limits = codePlans[plan], usage = readCodeUsage();
  const amount = Math.max(0, Math.floor(Number(tokens) || 0));
  const monthlyRoom = Math.max(0, limits.monthly - usage.monthUsed);
  const monthlyPart = Math.min(amount, monthlyRoom);
  if (plan === "Ultra") { usage.monthUsed += monthlyPart; usage.dailyBonusUsed += Math.max(0, amount - monthlyPart); }
  else usage.monthUsed += amount;
  try { localStorage.setItem(`${codeUsageKey}:${accountStorageSuffix()}`, JSON.stringify(usage)); } catch {}
  renderCodeUsageSettings();
}

function saveResponseFeedback(prompt, reply, vote, controls) {
  const records = readResponseFeedback();
  const keyPrompt = prompt.slice(0, 1000);
  const keyReply = reply.slice(0, 2000);
  const existing = records.findIndex((item) => item.prompt === keyPrompt && item.reply === keyReply);
  const record = { prompt: keyPrompt, reply: keyReply, vote, updatedAt: Date.now() };
  if (existing >= 0) records[existing] = record; else records.push(record);
  try { localStorage.setItem(feedbackStorageKey, JSON.stringify(records.slice(-100))); }
  catch { controls.note.textContent = "Could not save feedback in this browser."; return; }
  controls.up.setAttribute("aria-pressed", String(vote === 1));
  controls.down.setAttribute("aria-pressed", String(vote === -1));
  controls.note.textContent = vote === 1 ? "Saved. Nexus will lean toward this style for similar prompts." : "Saved. Nexus will lean away from this style for similar prompts.";
}

function addFeedbackControls(row, prompt, reply) {
  if (!prompt) return;
  const bar = document.createElement("div"); bar.className = "feedback-bar";
  const label = document.createElement("span"); label.className = "feedback-label"; label.textContent = "Was this useful?";
  const up = document.createElement("button"); up.type = "button"; up.className = "feedback-button"; up.textContent = "👍"; up.title = "Use this response style more for similar prompts"; up.setAttribute("aria-label", up.title);
  const down = document.createElement("button"); down.type = "button"; down.className = "feedback-button"; down.textContent = "👎"; down.title = "Use this response style less for similar prompts"; down.setAttribute("aria-label", down.title);
  const note = document.createElement("span"); note.className = "feedback-note";
  const controls = { up, down, note };
  const record = readResponseFeedback().find((item) => item.prompt === prompt.slice(0, 1000) && item.reply === reply.slice(0, 2000));
  if (record?.vote === 1) up.setAttribute("aria-pressed", "true");
  if (record?.vote === -1) down.setAttribute("aria-pressed", "true");
  up.addEventListener("click", () => saveResponseFeedback(prompt, reply, 1, controls));
  down.addEventListener("click", () => saveResponseFeedback(prompt, reply, -1, controls));
  bar.append(label, up, down, note); row.append(bar);
}

function addTypingIndicator(statusText = "Generating", miniMode = false) {
  const row = document.createElement("article"); row.className = "message assistant typing-message"; row.setAttribute("role", "status"); row.setAttribute("aria-label", "Nexus is generating a reply");
  const label = document.createElement("div"); label.className = "message-label"; label.textContent = "NEXUS";
  const body = document.createElement("div"); body.className = `typing-indicator${miniMode ? " mini-thinking" : ""}`;
  const text = document.createElement("span"); text.className = "typing-status-label"; text.textContent = statusText;
  if (miniMode) {
    row.classList.add("mini-mode");
    const team = document.createElement("span"); team.className = "mini-team"; team.setAttribute("aria-hidden", "true");
    for (let index = 0; index < 3; index++) { const bot = document.createElement("i"); bot.className = `mini-bot mini-bot-${index + 1}`; bot.innerHTML = "<b></b><b></b><em></em>"; team.append(bot); }
    text.textContent = "Nexus Minis thinking & judging…";
    body.append(team, text);
  } else {
  const dots = document.createElement("span"); dots.className = "typing-dots"; dots.setAttribute("aria-hidden", "true");
  for (let index = 0; index < 3; index++) { const dot = document.createElement("i"); dots.append(dot); }
    body.append(text, dots);
  }
  row.append(label, body); messages.append(row); row.scrollIntoView({ behavior: "smooth", block: "end" });
  return row;
}

function neuralWeightSvg(matrix, mode) {
  const n = matrix.dimensions, values = matrix.values;
  const max = Math.max(1e-9, ...values.map((value) => Math.abs(Number(value) || 0)));
  if (mode === "weights-2d") {
    const cell = 5, margin = 70, size = n * cell, cells = [];
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const value = Number(values[r * n + c]) || 0, level = Math.min(1, Math.abs(value) / max);
      const color = value >= 0 ? `rgb(${Math.round(45+level*135)},${Math.round(35+level*70)},${Math.round(90+level*165)})` : `rgb(${Math.round(35+level*80)},${Math.round(70+level*110)},${Math.round(95+level*150)})`;
      cells.push(`<rect x="${margin+c*cell}" y="${margin+r*cell}" width="${cell}" height="${cell}" fill="${color}"/>`);
    }
    return `<svg xmlns="http://www.w3.org/2000/svg" width="700" height="700" viewBox="0 0 700 700"><rect width="100%" height="100%" rx="18" fill="#10131d"/><text x="350" y="28" text-anchor="middle" fill="#f1efff" font-size="16" font-family="Segoe UI,sans-serif">${escapeXml(matrix.name)} · ${n} × ${n} weights</text><text x="350" y="50" text-anchor="middle" fill="#a9a9bc" font-size="11" font-family="Segoe UI,sans-serif">Each pixel is one saved model parameter</text>${cells.join("")}<text x="${margin}" y="${margin+size+22}" fill="#c7c3df" font-size="11">Input dimension</text><text x="20" y="${margin+size/2}" transform="rotate(-90 20 ${margin+size/2})" fill="#c7c3df" font-size="11">Output dimension</text><rect x="${margin}" y="${margin+size+36}" width="20" height="12" fill="#775fd0"/><text x="${margin+26}" y="${margin+size+47}" fill="#c7c3df" font-size="10">positive</text><rect x="${margin+100}" y="${margin+size+36}" width="20" height="12" fill="#3d80be"/><text x="${margin+126}" y="${margin+size+47}" fill="#c7c3df" font-size="10">negative</text></svg>`;
  }
  const bins = 36, stride = n / bins, width = 1000, height = 690, tileX = 10, tileY = 6, pieces = [];
  for (let r = bins - 1; r >= 0; r--) for (let c = 0; c < bins; c++) {
    let total = 0, count = 0;
    for (let y = Math.floor(r*stride); y < Math.floor((r+1)*stride); y++) for (let x = Math.floor(c*stride); x < Math.floor((c+1)*stride); x++) { total += Number(values[y*n+x]) || 0; count++; }
    const value = total / Math.max(1, count), level = Math.min(1, Math.abs(value) / max * 3), barHeight = 4 + level * 92;
    const x = width/2 + (c-r)*tileX, y = 170 + (c+r)*tileY-barHeight;
    const red = value >= 0 ? Math.round(24 + level * 25) : Math.round(72 + level * 145);
    const green = value >= 0 ? Math.round(94 + level * 145) : Math.round(35 + level * 42);
    const blue = value >= 0 ? Math.round(115 + level * 105) : Math.round(120 + level * 120);
    const top = `rgb(${red},${green},${blue})`;
    pieces.push(`<path d="M${x} ${y}l${tileX} ${tileY}v${barHeight}l-${tileX} -${tileY}z" fill="rgb(${Math.floor(red*.56)},${Math.floor(green*.56)},${Math.floor(blue*.62)})" stroke="#141b2a" stroke-width=".7"/><path d="M${x} ${y}l-${tileX} ${tileY}v${barHeight}l${tileX} -${tileY}z" fill="rgb(${Math.floor(red*.7)},${Math.floor(green*.7)},${Math.floor(blue*.72)})" stroke="#141b2a" stroke-width=".7"/><path d="M${x-tileX} ${y+tileY}l${tileX} -${tileY}l${tileX} ${tileY}l-${tileX} ${tileY}z" fill="${top}" stroke="#d9e2f033" stroke-width=".55"><title>Average weight ${value.toFixed(4)}</title></path>`);
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" class="weight-surface-3d"><defs><linearGradient id="weight-bg" x2="0" y2="1"><stop stop-color="#131c2a"/><stop offset="1" stop-color="#0d1119"/></linearGradient></defs><rect width="100%" height="100%" fill="url(#weight-bg)"/><text x="500" y="30" text-anchor="middle" class="bridge-map-title">${escapeXml(matrix.name)} · 3D weight landscape</text><text x="500" y="52" text-anchor="middle" class="bridge-map-subtitle">${n} × ${n} saved parameters · averaged into a 36 × 36 height surface</text><path d="M${width/2-bins*tileX} 170 L${width/2} ${170+bins*tileY} L${width/2+bins*tileX} 170" fill="none" stroke="#a8b3c633" stroke-width="1.2"/>${pieces.join("")}<path d="M${width/2-bins*tileX} 170 L${width/2} ${170+bins*tileY} L${width/2+bins*tileX} 170" fill="none" stroke="#a8b3c655" stroke-width="1"/><text x="${width/2}" y="${170+bins*tileY+18}" text-anchor="middle" class="weight-axis-label">Embedding dimension</text><text x="${width/2-bins*tileX-18}" y="${170+bins*tileY/2}" transform="rotate(-30 ${width/2-bins*tileX-18} ${170+bins*tileY/2})" class="weight-axis-label">Output dimension</text><text x="500" y="650" text-anchor="middle" class="weight-axis-label">Height = absolute weight · teal = positive · violet = negative</text><rect x="340" y="662" width="14" height="10" fill="#36d4b0"/><text x="360" y="671" class="weight-axis-label">positive</text><rect x="455" y="662" width="14" height="10" fill="#bd6add"/><text x="475" y="671" class="weight-axis-label">negative</text></svg>`;
}

// ---- Neural Bridge ring maps (circle + square share one graph) ----
function bridgeDetailSetting() {
  const value = document.querySelector("#bridge-detail")?.value || "90";
  const table = { "90": { maxNodes: 90, limit: 400 }, "200": { maxNodes: 200, limit: 1500 }, "400": { maxNodes: 400, limit: 4000 }, "all": { maxNodes: Infinity, limit: 20000 } };
  return table[value] || table["90"];
}
function buildBridgeMap(data, shape, options = {}) {
  const maxNodes = Number.isFinite(options.maxNodes) ? options.maxNodes : Infinity;
  const links = Array.isArray(data.links) ? data.links : [];
  const report = data.bridgeReport || {};
  const last = data.lastRequest || null;
  const lower = (value) => String(value).toLowerCase();
  const lastWord = (value) => lower(value).split(/\s+/).filter(Boolean).at(-1);
  const pathWords = (report.path || []).map(lower);
  const pathSet = new Set(pathWords);
  const promptSet = new Set((last?.topics || []).map(lower));
  const nodeMap = new Map(), edgeMap = new Map();
  const edgeFor = (source, target) => {
    const key = `${source}\u0000${target}`;
    let edge = edgeMap.get(key);
    if (!edge) { edge = { source, target, weight: 1, freq: 0, verified: false, contexts: [], live: 0 }; edgeMap.set(key, edge); }
    return edge;
  };
  for (const link of links) {
    const source = lastWord(link.from), target = lower(link.to);
    if (!source || !target || source === target) continue;
    const edge = edgeFor(source, target);
    edge.weight = Math.max(edge.weight, Number(link.weight) || 1);
    edge.freq += Number(link.observedFrequency) || 1;
    edge.verified = edge.verified || Boolean(link.verified);
    if (edge.contexts.length < 3 && lower(link.from) !== source && !edge.contexts.includes(lower(link.from))) edge.contexts.push(lower(link.from));
  }
  // live edges: the exact walk the last reply took (kept even when the link would otherwise be trimmed)
  let liveCount = 0;
  const liveWords = new Set();
  const steps = Array.isArray(report.steps) ? report.steps : [];
  for (const step of steps) {
    const source = lastWord(step.context || ""), target = lower(step.word || "");
    if (!source || !target || source === target) continue;
    const edge = edgeFor(source, target); edge.weight = Math.max(edge.weight, Number(step.weight) || 1);
    if (!edge.live) edge.live = ++liveCount;
    liveWords.add(source); liveWords.add(target);
  }
  for (let i = 0; i + 1 < pathWords.length; i++) {
    if (pathWords[i] === pathWords[i + 1]) continue;
    const edge = edgeFor(pathWords[i], pathWords[i + 1]);
    if (!edge.live) edge.live = ++liveCount;
    liveWords.add(pathWords[i]); liveWords.add(pathWords[i + 1]);
  }
  const degreeMap = new Map();
  for (const e of edgeMap.values()) for (const w of [e.source, e.target]) degreeMap.set(w, (degreeMap.get(w) || 0) + 1);
  const keptWords = new Set([...liveWords, ...[...degreeMap].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).slice(0, maxNodes).map(([w]) => w)]);
  const edges = [...edgeMap.values()].filter((e) => keptWords.has(e.source) && keptWords.has(e.target));
  const nodes = new Map([...keptWords].map((word) => [word, { word, out: 0, inn: 0, deg: 0, verified: false }]));
  for (const e of edges) {
    const a = nodes.get(e.source), b = nodes.get(e.target);
    a.out++; b.inn++; a.deg++; b.deg++;
    if (e.verified) { a.verified = true; b.verified = true; }
  }
  const verifiedCount = edges.filter((e) => e.verified).length;
  const caption = shape === "circle" ? "circle" : "square";
  const title = data.inspectedDomain === "Words" ? `Words Neural Bridge · adjacent-word links · ${caption} layout` : `Transformer processing · ${caption} layout`;
  const total = Number(data.linkCount) || edgeMap.size;
  const style = `<style>
    #processing-traveler{display:none;fill:#ffcf62}
    .bg{fill:#0d1119}.t{fill:#e3e8f2;font:600 17px Segoe UI,sans-serif}.s{fill:#a8b0c0;font:12px Segoe UI,sans-serif}
    .h{fill:#e3e8f2;font:600 13px Segoe UI,sans-serif}.p{fill:#b7c0d0;font:11.5px ui-monospace,Consolas,monospace}.pg{fill:#ffd27a;font:11.5px ui-monospace,Consolas,monospace}
    .box{fill:#111622;stroke:#2a3150;stroke-width:1}
    .guide{fill:none;stroke:#3a3f66;stroke-width:1;stroke-dasharray:3 7;opacity:.7}
    .edge{fill:none;stroke:#8b7cf0;stroke-linecap:round;transition:opacity .12s,stroke .12s}.edge.ok{stroke:#39d98a}
    .edge.live{stroke:#ffd27a;stroke-dasharray:8 5;animation:flow 1.1s linear infinite;filter:drop-shadow(0 0 3px #ffc65c)}
    @keyframes flow{to{stroke-dashoffset:-26}}
    @keyframes halo{from{opacity:.95}to{opacity:.25}}
    .halo{fill:none;stroke:#ffd27a;stroke-width:2;animation:halo .9s ease-in-out infinite alternate;pointer-events:none}
    @media (prefers-reduced-motion:reduce){.edge.live,.halo{animation:none}}
    .node circle.dot{stroke:#0d1119;stroke-width:1.5;cursor:pointer}.node text{fill:#d8d4ff;font-family:Segoe UI,sans-serif;pointer-events:none}
    .node.hub text{font-weight:700;fill:#fff}.node.path text{fill:#ffe3a3}.node.prompt text{fill:#9fe7f7}
    .elabel{fill:#c9c4ff;font:8px ui-monospace,Consolas,monospace;paint-order:stroke;stroke:#0d1119;stroke-width:2.5px;pointer-events:none}
    .elabel.live{fill:#ffd27a;font-size:11px;font-weight:700;stroke-width:3px}
    .legend{fill:#a8b0c0;font:11px Segoe UI,sans-serif}
    svg.focus .edge{opacity:.04!important}svg.focus .node{opacity:.28}svg.focus .elabel{opacity:0}
    svg.focus .node.on{opacity:1}svg.focus .edge.out{opacity:1!important;stroke:#ffd27a;animation:none;stroke-dasharray:none}svg.focus .edge.in{opacity:1!important;stroke:#5fd8ff;animation:none;stroke-dasharray:none}
  </style>`;
  if (!edges.length) {
    const emptyMessage = data.inspectedDomain === "Words" ? "No Words quiz links are stored yet. Train and test Words to add them." : "This mode generates with its Transformer. Word-link maps do not generate its replies.";
    return `<svg xmlns="http://www.w3.org/2000/svg" class="bridge-ring-map" width="100%" viewBox="0 0 1000 300" role="img" aria-label="${escapeXml(title)}">${style}<rect class="bg" width="1000" height="300"/><text class="t" x="24" y="34">${escapeXml(title)}</text><text class="s" x="24" y="62">${escapeXml(emptyMessage)}</text><path id="process-route" d="M0 0" fill="none"/><circle id="processing-traveler" r="8" cx="0" cy="0"/></svg>`;
  }
  // order the ring so linked words sit near each other
  const adj = new Map([...nodes.keys()].map((w) => [w, []]));
  for (const e of edges) { adj.get(e.source).push(e.target); adj.get(e.target).push(e.source); }
  const byDegree = [...nodes.values()].sort((a, b) => b.deg - a.deg || a.word.localeCompare(b.word));
  const seen = new Set(), order = [];
  for (const start of byDegree) {
    if (seen.has(start.word)) continue;
    seen.add(start.word); const queue = [start.word];
    while (queue.length) {
      const word = queue.shift(); order.push(word);
      for (const next of [...adj.get(word)].sort((a, b) => nodes.get(b).deg - nodes.get(a).deg)) if (!seen.has(next)) { seen.add(next); queue.push(next); }
    }
  }
  // the ring grows with the word count so every label keeps ~12px of room
  const count = order.length, SPACING = 12;
  const R = Math.max(305, count * SPACING / (2 * Math.PI)), half = Math.max(290, count * SPACING / 8);
  const ext = shape === "circle" ? R : half, pad = 135, top = 100;
  const W = Math.max(1000, 2 * (ext + pad)), cx = W / 2, cy = top + pad + ext;
  const perimeter = 8 * half, fontSize = 10, hubFont = 11.5;
  const pos = new Map();
  order.forEach((word, i) => {
    let x, y, out;
    if (shape === "circle") { const a = -Math.PI / 2 + i * 2 * Math.PI / count; x = cx + Math.cos(a) * R; y = cy + Math.sin(a) * R; out = a * 180 / Math.PI; }
    else {
      let d = (i + 0.5) * perimeter / count; const side = half * 2;
      if (d < side) { x = cx - half + d; y = cy - half; out = -90; }
      else if ((d -= side) < side) { x = cx + half; y = cy - half + d; out = 0; }
      else if ((d -= side) < side) { x = cx + half - d; y = cy + half; out = 90; }
      else { d -= side; x = cx - half; y = cy + half - d; out = 180; }
    }
    pos.set(word, { x, y, out });
  });
  const maxFreq = Math.max(1, ...edges.map((e) => e.freq));
  const norm = (e) => Math.log1p(e.freq) / Math.log1p(maxFreq);
  const density = Math.min(1, 900 / edges.length), f = (n) => n.toFixed(1);
  const curve = (e) => {
    const a = pos.get(e.source), b = pos.get(e.target);
    const mx = (a.x + b.x) / 2, my = (a.y + b.y) / 2, chord = Math.hypot(a.x - b.x, a.y - b.y);
    const t = Math.min(1, chord / (shape === "circle" ? 2 * R : 2.4 * half)), k = 1 - 0.82 * Math.pow(t, 0.7);
    const qx = cx + (mx - cx) * k, qy = cy + (my - cy) * k;
    return { a, b, qx, qy, mid: { x: 0.25 * a.x + 0.5 * qx + 0.25 * b.x, y: 0.25 * a.y + 0.5 * qy + 0.25 * b.y } };
  };
  const drawEdge = (e) => {
    const c = curve(e), n = norm(e), live = e.live > 0;
    const width = live ? 3 : (0.5 + 1.7 * n + (e.weight > 1 ? 0.5 : 0)) * (0.45 + 0.55 * density);
    const opacity = live ? 1 : (0.14 + 0.6 * n) * (0.55 + 0.45 * density);
    const tip = `${e.source} → ${e.target}${live ? ` · step ${e.live} of the last reply` : ""}\nweight ${e.weight.toFixed(2)} · seen ${e.freq.toLocaleString()}×${e.verified ? " · verified by a correct test answer" : " · not test-verified"}${e.contexts.length ? `\ncontexts: ${e.contexts.join(" | ")}` : ""}`;
    return `<path class="edge${e.verified ? " ok" : ""}${live ? " live" : ""}" data-s="${escapeXml(e.source)}" data-t="${escapeXml(e.target)}" d="M${f(c.a.x)} ${f(c.a.y)} Q${f(c.qx)} ${f(c.qy)} ${f(c.b.x)} ${f(c.b.y)}" stroke-width="${width.toFixed(2)}" style="opacity:${opacity.toFixed(2)}"><title>${escapeXml(tip)}</title></path>`;
  };
  const normal = edges.filter((e) => !e.live).sort((a, b) => a.freq - b.freq), live = edges.filter((e) => e.live).sort((a, b) => a.live - b.live);
  const edgeSvg = normal.map(drawEdge).join("") + live.map(drawEdge).join("");
  const strongest = [...edges].sort((a, b) => (Number(b.verified) - Number(a.verified)) || b.weight - a.weight || b.freq - a.freq);
  const edgeLabels = strongest.filter((e) => !e.live).slice(0, 14).map((e) => {
    const m = curve(e).mid, text = e.weight > 1.001 ? `w ${e.weight.toFixed(2)}` : `×${e.freq.toLocaleString()}`;
    return `<text class="elabel" x="${f(m.x)}" y="${f(m.y)}" text-anchor="middle">${escapeXml(text)}</text>`;
  }).join("") + live.map((e) => { const m = curve(e).mid; return `<text class="elabel live" x="${f(m.x)}" y="${f(m.y)}" text-anchor="middle">${e.live}</text>`; }).join("");
  const hubCut = byDegree[Math.min(9, byDegree.length - 1)].deg;
  const nodeSvg = order.map((word) => {
    const n = nodes.get(word), p = pos.get(word), r = Math.min(11, 2.6 + Math.sqrt(n.deg) * 1.35);
    const isLive = liveWords.has(word);
    const fill = pathSet.has(word) ? "#ddb361" : promptSet.has(word) ? "#35a5bf" : n.verified ? "#39d98a" : "#b9b4ff";
    const rad = p.out * Math.PI / 180, off = r + (isLive ? 10 : 7), tx = p.x + Math.cos(rad) * off, ty = p.y + Math.sin(rad) * off;
    const flip = Math.cos(rad) < -0.01, rot = flip ? p.out + 180 : p.out;
    const hub = n.deg >= hubCut && n.deg > 2;
    const cls = ["node", hub ? "hub" : "", pathSet.has(word) ? "path" : "", promptSet.has(word) ? "prompt" : ""].filter(Boolean).join(" ");
    const tip = `${word}\n${n.out} outgoing · ${n.inn} incoming links${pathSet.has(word) ? "\non the latest reply path" : ""}${promptSet.has(word) ? "\nfrom the latest prompt" : ""}`;
    return `<g class="${cls}" data-w="${escapeXml(word)}" tabindex="0"><title>${escapeXml(tip)}</title>${isLive ? `<circle class="halo" cx="${f(p.x)}" cy="${f(p.y)}" r="${(r + 4.5).toFixed(1)}"/>` : ""}<circle class="dot" cx="${f(p.x)}" cy="${f(p.y)}" r="${r.toFixed(1)}" fill="${fill}"/><text style="font-size:${hub || isLive ? hubFont : fontSize}px" transform="translate(${f(tx)} ${f(ty + 3.5)}) rotate(${f(rot)})" text-anchor="${flip ? "end" : "start"}">${escapeXml(word.slice(0, 18))}</text></g>`;
  }).join("");
  const guides = shape === "circle"
    ? [1, 0.66, 0.33].map((k) => `<circle class="guide" cx="${cx}" cy="${cy}" r="${(R * k).toFixed(0)}"/>`).join("")
    : [1, 0.66, 0.33].map((k) => `<rect class="guide" x="${(cx - half * k).toFixed(0)}" y="${(cy - half * k).toFixed(0)}" width="${(half * 2 * k).toFixed(0)}" height="${(half * 2 * k).toFixed(0)}" rx="${(10 * k).toFixed(0)}"/>`).join("");
  const routeWords = pathWords.filter((w) => pos.has(w)).length >= 2 ? pathWords.filter((w) => pos.has(w)) : byDegree.slice(0, 6).map((n) => n.word);
  const route = `M${routeWords.map((w) => `${f(pos.get(w).x)} ${f(pos.get(w).y)}`).join(" L")}`;
  const topList = strongest.slice(0, 5).map((e) => `${e.source} → ${e.target}`).join("  ·  ");
  // ---- live activity panel: only values the server actually reported ----
  const neural = data.neural || {}, num = (v) => Number(v || 0);
  const col = (x, heading, lines, cls = "p") => `<text class="h" x="${x}" y="0">${escapeXml(heading)}</text>${lines.map((line, i) => `<text class="${cls}" x="${x}" y="${(i + 1) * 17}">${escapeXml(String(line).slice(0, 52))}</text>`).join("")}`;
  const reqLines = last ? [
    `${last.tokenCount ?? 0} tokens · ${last.sentenceCount ?? 0} sentences`,
    `intent: ${last.intentRouter || last.intent || "none"}`,
    `question type: ${last.questionType || "none"}`, `action: ${last.action || "respond"}${last.requestedObject ? ` → ${last.requestedObject}` : ""}`,
    last.contextLink?.active ? `context: resolved “${last.contextLink.referent}”` : `context: ${last.contextLink?.messagesUsed || 0} recent messages checked`,
    `retrieved passages: ${last.retrievalCount ?? 0}`, `relevance: ${last.relevance == null ? "not scored" : `${last.relevance}/100`}`
  ] : ["No request yet. Send a chat message,", "then refresh the model map: the reply's", "path will light up in gold."];
  const modelLines = [
    neural.architecture ? `${neural.architecture}` : "no neural checkpoint info",
    neural.layersCount ? `${neural.layersCount} layers · d ${neural.dModel} · ${neural.heads} heads` : "layers: not reported",
    neural.vocabularySize ? `vocab ${num(neural.vocabularySize).toLocaleString()} · context ${num(neural.contextLength)}` : "vocab: not reported",
    neural.latestTrainLoss !== undefined ? `loss train ${num(neural.latestTrainLoss).toFixed(3)} · val ${num(neural.validationLoss).toFixed(3)}` : "loss: not trained",
    neural.backend ? `backend ${neural.backend}` : "backend: not reported",
    last?.temperature !== undefined ? `temperature ${last.temperature} · top-k ${last.topK}` : "sampling: no reply yet",
    last?.generatedTokens !== undefined ? `${last.generatedTokens} tokens · ${Math.round(num(last.generationMs))} ms · ${num(last.tokensPerSecond).toFixed(1)} tok/s` : "speed: no reply yet"
  ];
  const stepLines = steps.length ? steps.slice(0, 7).map((s, i) => `${i + 1}. ${lastWord(s.context || "")} → ${s.word}  w ${num(s.weight).toFixed(2)}`) : ["No recorded learned path for the last reply."];
  const trace = Array.isArray(last?.stepTrace) ? last.stepTrace : [];
  const traceText = trace.length ? `Generated tokens: ${trace.map((t) => { const tk = String(t.token).replace(/\n/g, "⏎").replace(/ /g, "·"); return t.attempts > 1 ? `${tk}↻${t.attempts - 1}` : tk; }).join(" ")}   (↻ = candidates rejected before this one was accepted)` : "";
  const panelY = cy + ext + pad - 20, colW = Math.min(330, (W - 48) / 3);
  const panel = `<rect class="box" x="16" y="${panelY - 24}" width="${W - 32}" height="${traceText ? 176 : 150}" rx="10"/><g transform="translate(0 ${panelY})">${col(30, "Latest request", reqLines)}${col(30 + colW, "Model and sampling", modelLines)}${col(30 + colW * 2, "Live path (gold)", stepLines, "pg")}${traceText ? `<text class="p" x="30" y="${8 * 17 + 6}">${escapeXml(traceText.slice(0, Math.floor((W - 60) / 6.6)))}</text>` : ""}</g>`;
  // ---- model internals captured by transformer.js while the last reply was generated ----
  const show = (token) => String(token).replace(/\n/g, "⏎").replace(/ /g, "·");
  const traced = trace.filter((step) => step.trace?.top).slice(-8);
  let sectionY = panelY - 24 + (traceText ? 176 : 150) + 26, sectionsSvg = "";
  if (traced.length) {
    const colW2 = Math.min(170, (W - 48) / traced.length), barMax = colW2 - 104;
    sectionsSvg += `<text class="h" x="24" y="${sectionY}">Next-token probabilities (full vocabulary, after temperature and bridge bias; the reply samples from the top ${escapeXml(String(traced[0].trace.topK))})</text>`;
    traced.forEach((step, j) => {
      const x0 = 30 + j * colW2, t = step.trace;
      let svgCol = `<text class="pg" x="${x0}" y="${sectionY + 22}">#${trace.length - traced.length + j + 1} ${escapeXml(show(t.chosen).slice(0, 12))} · ${(t.chosenP * 100).toFixed(1)}%</text>`;
      t.top.slice(0, 5).forEach((c, k) => {
        const y = sectionY + 40 + k * 16, chosen = c.token === t.chosen;
        svgCol += `<text class="p" x="${x0}" y="${y}">${escapeXml(show(c.token).slice(0, 9))}</text><rect x="${x0 + 74}" y="${y - 9}" width="${Math.max(1, barMax * c.p).toFixed(1)}" height="9" rx="2" fill="${chosen ? "#ffd27a" : "#8b7cf0"}"><title>${escapeXml(`${show(c.token)}: ${(c.p * 100).toFixed(2)}%`)}</title></rect><text class="p" x="${(x0 + 78 + Math.max(1, barMax * c.p)).toFixed(1)}" y="${y}" style="font-size:9px">${(c.p * 100).toFixed(0)}%</text>`;
      });
      svgCol += `<text class="legend" x="${x0}" y="${sectionY + 40 + 5 * 16 + 4}">entropy ${t.entropy} nats</text>`;
      sectionsSvg += svgCol;
    });
    sectionY += 40 + 5 * 16 + 30;
  } else if (last) {
    sectionsSvg += `<text class="legend" x="24" y="${sectionY}">Per-token probabilities and attention appear when the last reply came from a trained pure-JavaScript Transformer checkpoint.</text>`;
    sectionY += 26;
  }
  const lastTrace = trace.at(-1)?.trace;
  if (lastTrace?.layers?.length) {
    const layers = lastTrace.layers, win = lastTrace.window.length;
    const cell = Math.max(8, Math.min(24, (W - 520) / Math.max(1, win))), gx = 70, labelH = 84, gy = sectionY + 26 + labelH, rowH = 18;
    sectionsSvg += `<text class="h" x="24" y="${sectionY}">Attention at the last generated token “${escapeXml(show(lastTrace.chosen))}” · rows = layers, columns = recent context tokens, brightness = attention averaged over heads (scaled per row)</text>`;
    lastTrace.window.forEach((token, j) => { sectionsSvg += `<text class="p" style="font-size:9.5px" transform="translate(${(gx + j * cell + cell / 2).toFixed(1)} ${gy - 6}) rotate(-55)">${escapeXml(show(token).slice(0, 12))}</text>`; });
    const rx = gx + win * cell + 22;
    sectionsSvg += `<text class="legend" x="${rx}" y="${gy - 8}">attn out · ffn out · ffn active · strongest head</text>`;
    layers.forEach((layer, li) => {
      const y = gy + li * rowH, peak = Math.max(...layer.avg, 1e-6);
      const headTip = layer.heads.map((hd, hi) => `head ${hi + 1} → ${show(hd.token)} (${(hd.w * 100).toFixed(1)}%)`).join("\n");
      sectionsSvg += `<text class="p" x="${gx - 8}" y="${y + 12}" text-anchor="end"><title>${escapeXml(headTip)}</title>L${li + 1}</text>`;
      layer.avg.forEach((value, j) => { sectionsSvg += `<rect x="${(gx + j * cell).toFixed(1)}" y="${y}" width="${(cell - 1).toFixed(1)}" height="${rowH - 2}" fill="#8b7cf0" fill-opacity="${(0.05 + 0.95 * value / peak).toFixed(2)}"><title>${escapeXml(`L${li + 1} · ${show(lastTrace.window[j])} · ${(value * 100).toFixed(1)}% avg over ${layer.heads.length} heads`)}</title></rect>`; });
      const top = layer.heads.reduce((best, hd, hi) => (hd.w > best.w ? { ...hd, hi } : best), { w: -1 });
      sectionsSvg += `<text class="p" x="${rx}" y="${y + 12}">${layer.attnNorm.toFixed(2)} · ${layer.ffnNorm.toFixed(2)} · ${(layer.ffActive * 100).toFixed(0)}% · h${top.hi + 1}→${escapeXml(show(top.token).slice(0, 10))} ${(top.w * 100).toFixed(0)}%</text>`;
    });
    sectionY = gy + layers.length * rowH + 30;
  }
  const ly = sectionY + 4;
  const H = ly + 26;
  const legend = `<line x1="24" y1="${ly}" x2="50" y2="${ly}" stroke="#8b7cf0" stroke-width="2"/><text class="legend" x="56" y="${ly + 4}">learned link</text>
    <line x1="150" y1="${ly}" x2="176" y2="${ly}" stroke="#39d98a" stroke-width="2"/><text class="legend" x="182" y="${ly + 4}">verified by correct test answer</text>
    <line x1="366" y1="${ly}" x2="392" y2="${ly}" stroke="#ffd27a" stroke-width="3" stroke-dasharray="6 4"/><text class="legend" x="398" y="${ly + 4}">last reply's path (numbered)</text>
    <circle cx="576" cy="${ly}" r="5" fill="#35a5bf"/><text class="legend" x="586" y="${ly + 4}">prompt word</text>
    <text class="legend" x="680" y="${ly + 4}">size = link count · hover a word: gold out, blue in</text>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="bridge-ring-map" width="100%" viewBox="0 0 ${f(W)} ${f(H)}" role="img" aria-label="${escapeXml(title)}">${style}<rect class="bg" width="${f(W)}" height="${f(H)}"/>
    <text class="t" x="24" y="34">${escapeXml(title)}</text>
    <text class="s" x="24" y="56">${nodes.size.toLocaleString()} words · ${edges.length.toLocaleString()} links shown${total > edges.length ? ` of ${total.toLocaleString()} learned` : ""} · ${verifiedCount.toLocaleString()} test-verified · ${escapeXml(data.inspectedDomain || "Talking")} domain</text>
    <text class="s" x="24" y="76">Strongest: ${escapeXml(topList)}</text>
    ${guides}<g class="edges">${edgeSvg}</g>${edgeLabels}<g class="nodes">${nodeSvg}</g>${panel}${sectionsSvg}${legend}
    <path id="process-route" d="${route}" fill="none" stroke="transparent"/><circle id="processing-traveler" r="8" cx="${f(pos.get(routeWords[0]).x)}" cy="${f(pos.get(routeWords[0]).y)}"/></svg>`;
}
function wireBridgeHover(svg) {
  if (!svg || !svg.classList.contains("bridge-ring-map")) return;
  const edges = [...svg.querySelectorAll(".edge")], nodes = [...svg.querySelectorAll(".node")];
  const byWord = new Map(nodes.map((n) => [n.dataset.w, n]));
  const edgesOf = new Map();
  for (const e of edges) for (const w of [e.dataset.s, e.dataset.t]) { if (!edgesOf.has(w)) edgesOf.set(w, []); edgesOf.get(w).push(e); }
  let active = [];
  const clear = () => { svg.classList.remove("focus"); for (const el of active) el.classList.remove("on", "in", "out"); active = []; };
  const focus = (word) => {
    clear(); svg.classList.add("focus");
    const self = byWord.get(word); if (self) { self.classList.add("on"); active.push(self); }
    for (const e of edgesOf.get(word) || []) {
      e.classList.add(e.dataset.s === word ? "out" : "in"); active.push(e);
      for (const w of [e.dataset.s, e.dataset.t]) { const n = byWord.get(w); if (n) { n.classList.add("on"); active.push(n); } }
    }
  };
  for (const n of nodes) {
    n.addEventListener("mouseenter", () => focus(n.dataset.w)); n.addEventListener("mouseleave", clear);
    n.addEventListener("focus", () => focus(n.dataset.w)); n.addEventListener("blur", clear);
  }
}

function renderBrainMap(data) {
  const status = document.querySelector("#brain-status");
  const stats = document.querySelector("#brain-stats");
  const report = document.querySelector("#pipeline-report");
  const canvas = document.querySelector("#brain-canvas");
  const download = document.querySelector("#download-brain-image");
  const links = Array.isArray(data.links) ? data.links : [];
  const selectedView = document.querySelector("#brain-view").value;
  const weightView = selectedView.startsWith("weights");
  const reportData = data.bridgeReport || {};
  const transformerMode = String(reportData.mode || "").startsWith("pure-transformer") || reportData.mode === "transformer-calculation";
  const activeSteps = Array.isArray(reportData.steps) ? reportData.steps.slice(-8) : [];
  const wordLanes = transformerMode ? [] : activeSteps.length ? activeSteps.map((step) => ({ from: step.context, to: step.word, weight: step.weight, verified: Number(step.weight) > 1, bridgeType: "live path" })) : links.slice(0, 12);
  const flow = [
    { label: "User Prompt", detail: (data.lastRequest?.topics || []).slice(0, 3).join(" ") || "Read full request", kind: "prompt" },
    { label: "Intent Router", detail: `${data.lastRequest?.intentRouter || reportData.intent || "Conversation"}`, kind: "intent" },
    { label: "Context Link", detail: data.lastRequest?.contextLink?.active ? `Resolves: ${data.lastRequest.contextLink.referent} · w ${Number(data.lastRequest.contextLink.weight || 1).toFixed(2)}` : `Recent chat · ${Number(data.lastRequest?.contextLink?.messagesUsed || 0)} turns`, kind: "context" },
    ...(transformerMode ? [
      ...(Number(data.lastRequest?.promptMemoryCount || 0) > 0 ? [{ label: "Prompt Memory", detail: `${Number(data.lastRequest.promptMemoryCount)} similar examples`, kind: "semantic" }] : []),
      ...(Number(data.lastRequest?.retrievalCount || 0) > 0 ? [{ label: "Knowledge Retrieval", detail: `${Number(data.lastRequest.retrievalCount)} learned passages`, kind: "semantic" }] : []),
      { label: "Transformer", detail: `${Number(data.neural?.layersCount || data.lastRequest?.layers || 8)} layers · ${Number(data.neural?.heads || data.lastRequest?.heads || 4)} heads`, kind: "neural" }
    ] : (reportData.path || []).slice(-8).map((word, index) => ({ label: `Word Bridge ${index + 1}`, detail: word, kind: "word" }))),
    { label: "Grammar Check", detail: "Sentence shape", kind: "grammar" },
    { label: "Relevance Check", detail: `Score ${data.lastRequest?.relevance ?? "pending"}`, kind: "verify" },
    { label: "Send", detail: "Response", kind: "send" }
  ];
  if (flow.length <= 6 && wordLanes.length) flow.splice(3, 0, ...wordLanes.slice(0, 4).map((link, index) => ({ label: `Bridge ${index + 1}`, detail: `${link.from} → ${link.to}`, kind: "word" })));
  const width = Math.max(1080, flow.length * 184), height = Math.max(410, wordLanes.length * 78 + 330), box = 142, gap = (width - flow.length * box) / Math.max(1, flow.length - 1), y = 105;
  const node = (x, yy, label, detail, kind, weight = null) => `<g class="bridge-square-node ${kind}" tabindex="0"><title>${escapeXml(`${label}: ${detail}${weight === null ? "" : ` · weight ${Number(weight).toFixed(2)}`}`)}</title><rect x="${x}" y="${yy}" width="${box}" height="96" rx="9"/><text class="bridge-node-label" x="${x + box / 2}" y="${yy + 32}" text-anchor="middle">${escapeXml(label)}</text><text class="bridge-node-detail" x="${x + box / 2}" y="${yy + 58}" text-anchor="middle">${escapeXml(String(detail).slice(0, 23))}</text>${weight === null ? "" : `<text class="bridge-node-weight" x="${x + box / 2}" y="${yy + 80}" text-anchor="middle">weight ${Number(weight).toFixed(2)}</text>`}</g>`;
  const chain = flow.map((entry, index) => node(index * (box + gap), y, entry.label, entry.detail, entry.kind, null)).join("");
  const connectors = flow.slice(0, -1).map((entry, index) => {
    const x1 = index * (box + gap) + box, x2 = (index + 1) * (box + gap);
    const bridge = wordLanes[index] || wordLanes.at(-1);
    const label = entry.kind === "word" && bridge ? `w ${Number(bridge.weight || 1).toFixed(2)}` : "";
    return `<path d="M${x1} ${y + 48} H${x2}" stroke="#64748b" stroke-width="2"/><text class="bridge-edge-label" x="${(x1 + x2) / 2}" y="${y + 37}" text-anchor="middle">${escapeXml(label)}</text>`;
  }).join("");
  const laneNodes = wordLanes.map((link, index) => {
    const yy = 255 + index * 78, stroke = link.verified ? "#39d98a" : "#667386";
    return `<g class="bridge-square-node word" tabindex="0"><title>${escapeXml(`${link.from} → ${link.to} · weight ${Number(link.weight || 1).toFixed(2)} · ${link.verified ? "test verified" : "not test verified"}`)}</title><rect x="30" y="${yy}" width="250" height="52" rx="7" style="stroke:${stroke}"/><text class="bridge-node-label" x="155" y="${yy + 21}" text-anchor="middle">${escapeXml(String(link.from).slice(0, 32))}</text><text class="bridge-node-weight" x="155" y="${yy + 40}" text-anchor="middle">context · ${Number(link.weight || 1).toFixed(2)}</text></g><path d="M280 ${yy + 26} H390" stroke="${stroke}" stroke-width="2"/><text class="bridge-edge-label" x="335" y="${yy + 19}" text-anchor="middle">${Number(link.weight || 1).toFixed(2)}</text><g class="bridge-square-node word" tabindex="0"><title>${escapeXml(`Next word: ${link.to}`)}</title><rect x="390" y="${yy}" width="190" height="52" rx="7" style="stroke:${stroke}"/><text class="bridge-node-label" x="485" y="${yy + 31}" text-anchor="middle">${escapeXml(String(link.to).slice(0, 25))}</text></g>`;
  }).join("");
  const graphCaption = escapeXml(data.graphType || "Weighted, labeled Neural Bridge");
  const lineStages = [
    ["Use Prompt", (data.lastRequest?.topics || []).slice(0, 3).join(" ") || "Waiting for prompt"],
    ["Read Request", `${data.lastRequest?.tokenCount || 0} tokens · ${data.lastRequest?.sentenceCount || 0} sentences`],
    ["Intent", data.lastRequest?.intentRouter || "Conversation"],
    ["Context", data.lastRequest?.contextLink?.active ? `Topic: ${data.lastRequest.contextLink.referent}` : "Recent chat checked"],
    ["Bridge", (reportData.path || []).slice(-3).join(" → ") || "Word route"],
    ["Word Links", activeSteps.at(-1) ? `${activeSteps.at(-1).context} → ${activeSteps.at(-1).word}` : `${Number(data.linkCount || 0).toLocaleString()} learned links`],
    ["Grammar", "Sentence check"],
    ["Relevance", data.lastRequest?.relevance == null ? "Pending" : `${data.lastRequest.relevance}/100`],
    ["Send", "Reply to chat"]
  ];
  const flatPoints = lineStages.map((_, i) => ({ x: 58 + i * (884 / (lineStages.length - 1)), y: 112 }));
  const flatRoute = `M${flatPoints.map((point) => `${point.x} ${point.y}`).join(" L")}`;
  const flatConnectors = flatPoints.slice(0, -1).map((point, i) => `<line x1="${point.x}" y1="${point.y}" x2="${flatPoints[i + 1].x}" y2="${flatPoints[i + 1].y}" class="pipeline-connector"/>`).join("");
  const flatNodes = lineStages.map(([label, detail], i) => {
    const point = flatPoints[i], verified = i === 4 && activeSteps.some((step) => Number(step.weight) > 1);
    return `<g class="pipeline-stage ${verified ? "verified" : ""}"><circle cx="${point.x}" cy="${point.y}" r="13"/><text x="${point.x}" y="${point.y - 28}" text-anchor="middle" class="pipeline-label">${escapeXml(label)}</text><text x="${point.x}" y="${point.y + 37}" text-anchor="middle" class="pipeline-detail">${escapeXml(String(detail).slice(0, 19))}</text></g>`;
  }).join("");
  const flatSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="neural-pipeline-map" width="100%" viewBox="0 0 1000 205" role="img" aria-label="Prompt processing pipeline"><rect width="1000" height="205" fill="#0d1119"/>${flatConnectors}<text x="24" y="24" class="bridge-map-title">Request processing · left to right</text>${flatNodes}<path id="process-route" d="${flatRoute}" fill="none" stroke="transparent"/><circle id="processing-traveler" r="8" cx="${flatPoints[0].x}" cy="${flatPoints[0].y}"/></svg>`;
  const bridgeOptions = { maxNodes: bridgeDetailSetting().maxNodes };
  const circleSvg = buildBridgeMap(data, "circle", bridgeOptions);
  const squareLayerSvg = buildBridgeMap(data, "square", bridgeOptions);
  const squareSvg = `<svg xmlns="http://www.w3.org/2000/svg" class="bridge-square-map" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#0d1119"/><text x="24" y="32" class="bridge-map-title">${graphCaption}</text>${connectors}${chain}<text x="30" y="225" class="bridge-map-subtitle">${activeSteps.length ? "Current request path" : "Learned bridge lanes · zoom to inspect individual word contexts"}</text>${laneNodes}<path id="process-route" d="M${flow.map((_, i) => `${i * (box + gap) + box / 2} ${y + 48}`).join(" L")}" fill="none" stroke="transparent"/><circle id="processing-traveler" r="8" cx="${box / 2}" cy="${y + 48}"/></svg>`;
  const svg = selectedView === "reasoning" ? reasoningSvg(data.reasoning) : weightView && data.neuralWeights ? neuralWeightSvg(data.neuralWeights, selectedView) : selectedView === "pipeline" ? flatSvg : selectedView === "circle" ? circleSvg : selectedView === "square" ? squareLayerSvg : squareSvg;
  if (brainImageUrl) URL.revokeObjectURL(brainImageUrl);
  brainImageUrl = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml;charset=utf-8" }));
  canvas.innerHTML = weightView && !data.neuralWeights ? `<p class="modal-note">${escapeXml(data.weightViewUnavailable || "No saved weights are available.")}</p>` : svg;
  canvas.dataset.view = selectedView;
  wireBridgeHover(canvas.querySelector("svg"));
  canvas.style.setProperty("--bridge-zoom", String(brainZoom));
  const svgElement = canvas.querySelector("svg"); if (svgElement && !["pipeline", "circle", "square"].includes(selectedView)) svgElement.style.transform = `scale(${brainZoom})`; else if (svgElement && ["circle", "square"].includes(selectedView)) svgElement.style.width = `${Math.round(brainZoom * 100)}%`;
  if (neuralProcessing) startBrainTraveler();
  download.href = brainImageUrl; download.download = selectedView === "weights-2d" ? "nexus-query-weights-2d.svg" : selectedView === "weights-3d" ? "nexus-query-weights-3d.svg" : `nexus-${String(data.inspectedDomain || "neural-bridges").toLowerCase()}-neural-bridges.svg`; download.hidden = weightView && !data.neuralWeights;
  stats.replaceChildren();
  const totalTokens = Object.entries(data.categories || {}).reduce((sum, [name, item]) => sum + (name === "Words" ? 0 : Number(item.usableTokens) || 0), 0);
  const talkingContexts = Number(data.categories?.Talking?.contexts) || 0;
  const modelSize = `${(Number(data.modelBytes || 0) / 1_000_000).toFixed(2)} MB of ${(Number(data.modelSizeLimitBytes || 0) / 1_000_000_000).toFixed(2)} GB`;
  const neural = data.neural || {};
  const neuralLabel = neural.architecture ? `${neural.architecture} · ${neural.trained ? `${Number(neural.parameterCount || 0).toLocaleString()} trained params` : `${Number(neural.configuredParameterCount || 0).toLocaleString()} configured params (not trained)`} · vocab ${Number(neural.vocabularySize || 0).toLocaleString()} · context ${Number(neural.contextLength || 0)}` : "Neural checkpoint not trained yet";
  const badges = [`${totalTokens.toLocaleString()} usable training tokens counted`, `${talkingContexts.toLocaleString()} legacy contexts`, data.inspectedDomain === "Words" ? `${Number(data.linkCount || 0).toLocaleString()} Words links` : "Transformer generation · no word-link edges", `${Number(data.knowledgePassages || 0).toLocaleString()} searchable passages`, neuralLabel, modelSize];
  if (neural.backend) badges.push(`Backend: ${neural.backend} · GPU memory cap ${neural.gpuCapApplied ? `${neural.gpuCapPercent}% active` : "not available/enforced"}`);
  if (neural.tokenizer) badges.push(`Tokenizer: ${neural.tokenizer}`);
  if (neural.activeVocabulary !== undefined) badges.push(`Vocabulary active ${Number(neural.activeVocabulary).toLocaleString()} · pruned ${Number(neural.prunedVocabulary).toLocaleString()} · ${Number(neural.vocabularySize ? 100*neural.activeVocabulary/neural.vocabularySize : 0).toFixed(1)}% active`);
  if (neural.latestTrainLoss !== undefined) badges.push(`Loss: train ${Number(neural.latestTrainLoss).toFixed(3)} · validation ${Number(neural.validationLoss).toFixed(3)} · ${Number(neural.trainingTokens || 0).toLocaleString()} / ${Number(neural.validationTokens || 0).toLocaleString()} usable tokens`);
  if (neural.discardedTokenCount !== null && neural.discardedTokenCount !== undefined) badges.push(`${Number(neural.discardedTokenCount).toLocaleString()} unmapped tokens discarded from this training corpus`);
  if (neural.trained) badges.push(`Evaluation: perplexity ${Number(neural.validationPerplexity).toFixed(2)} · next-token accuracy ${(100 * Number(neural.validationAccuracy || 0)).toFixed(2)}% · ${Number(neural.tokensPerSecond || 0).toLocaleString()} tokens/sec · tool-tag accuracy ${neural.toolTagAccuracy === null ? "n/a" : `${(100 * Number(neural.toolTagAccuracy)).toFixed(2)}%`}`);
  if (data.bridges) badges.push(`${Number(data.bridges.knownWords).toLocaleString()} learned bridge words · ${Number(data.bridges.observedEdges ?? data.linkCount).toLocaleString()} observed links · ${Number(data.bridges.verifiedLinks).toLocaleString()} test-verified links · ${Number(data.bridges.savedExamples).toLocaleString()} saved examples · ${Number(data.bridges.queuedQuestions).toLocaleString()} queued test questions · prep workers ${data.bridges.corpusWorkerLimit}/${data.bridges.cpuCoresAvailable} cores`);
  for (const label of badges) {
    const badge = document.createElement("span"); badge.className = "brain-stat"; badge.textContent = label; stats.append(badge);
  }
  if (data.lastRequest) {
    const last = data.lastRequest;
    const selection = last.contextSelection;
    const selectionText = selection ? `${selection.selected ? "matched" : "no match"}; ${selection.sourceSegments} source segments, ${selection.termMatches} topic matches, ${selection.actionMatches} action matches, ${selection.seedMatches} seed matches` : "not available";
    const lines = ["Latest request pipeline", `Tokens read: ${last.tokenCount}`, `Sentences: ${last.sentenceCount}`, `Intent router: ${last.intentRouter || last.intent} · weight ${Number(last.intentLinkWeight || 1).toFixed(2)}`, `Context link: ${last.contextLink?.active ? `resolved “${last.contextLink.referent}” from ${last.contextLink.messagesUsed} recent messages · weight ${Number(last.contextLink.weight || 1).toFixed(2)}` : `${last.contextLink?.messagesUsed || 0} recent messages checked; no pronoun resolution`}`, `Action: ${last.action}${last.requestedObject ? ` → ${last.requestedObject}` : ""}`, `Prompt Link: ${last.promptLink?.matched ? last.promptLink.normalizedGoal : "no trained intent match"}${last.promptLink?.outputType ? ` · output ${last.promptLink.outputType.extension || last.promptLink.outputType.kind}` : ""}${last.promptLink?.clarification ? ` · asked: ${last.promptLink.clarification}` : ""}`, `Question type: ${last.questionType || "none detected"}`, `Mode: ${last.domain}`, `Topics: ${(last.topics || []).join(", ") || "none"}`, `Task actions: ${(last.taskActions || []).join(", ") || "none detected"}`, `Key phrases: ${(last.phrases || []).join(" · ") || "none"}`, `Retrieved passages: ${last.retrievalCount}`, `Retrieved from: ${(last.retrievedDomains || []).join(", ") || "no training category"}`, `Model context: ${last.modelContextMatched === undefined ? "not used" : last.modelContextMatched ? `matched (${last.modelSeedTokens} seed tokens)` : "no matching source segment"}`, `Context selection: ${selectionText}`, `Neural bridge route: ${(last.bridge?.path || []).join(" → ") || "no bridge path"}`, `Bridge steps: ${(last.bridge?.steps || []).map((step) => `${step.context} → ${step.word} (${Number(step.weight).toFixed(2)})`).join(" · ") || "no recorded learned path"}`, `Similar training examples used: ${Number(last.bridge?.examplesUsed || 0)}`, `Relevance score: ${last.relevance === null ? "not scored (web search or file output)" : `${last.relevance}/100`}`];
    const training = Object.entries(data.categories || {}).map(([name, category]) => {
      const last = category.lastTraining;
      return last?.usableTokens !== undefined ? `${name} last training: ${last.level} × ${last.amount}, ${Number(last.usableTokens).toLocaleString()} usable tokens added, ${Number(last.discardedTokens || 0).toLocaleString()} unmapped discarded; ${Number(category.usableTokens || 0).toLocaleString()} usable total.` : `${name}: ${Number(category.usableTokens || 0).toLocaleString()} usable tokens counted; legacy totals are excluded because they included unmapped tokens.`;
    });
    const layers = (neural.layers || []).map((layer) => `${layer.name} [${layer.dimensions || "dimensions unavailable"}]: ${Number(layer.parameters).toLocaleString()} parameters`);
    report.textContent = `${lines.join("\n")}\n\nBrain & transformer layers\n${layers.join("\n")}\n\nTraining activity\n${training.join("\n")}`; report.hidden = false;
  } else {
    const training = Object.entries(data.categories || {}).map(([name, category]) => `${name}: ${Number(category.usableTokens || 0).toLocaleString()} usable tokens counted; ${Number(category.contexts || 0).toLocaleString()} contexts.`);
    const layers = (neural.layers || []).map((layer) => `${layer.name} [${layer.dimensions || "dimensions unavailable"}]: ${Number(layer.parameters).toLocaleString()} parameters`);
    report.textContent = `No request has passed through the chat pipeline in this session yet.\n\nBrain & transformer layers\n${layers.join("\n")}\n\nTraining activity\n${training.join("\n")}`; report.hidden = false;
  }
  status.textContent = weightView ? (data.neuralWeights ? `Rendered the saved ${data.neuralWeights.name} matrix in ${selectedView.endsWith("2d") ? "2D" : "3D"}.` : data.weightViewUnavailable || "No saved neural weights are available for this model.") : `Model view refreshed: ${data.graphType || "Transformer processing"}. It shows ${flow.length} processing stages and ${links.length} active word links.`;
}

function startBrainTraveler() {
  if (!neuralProcessing || brainAnimationFrame) return;
  brainAnimationStartedAt = performance.now();
  const frame = (now) => {
    brainAnimationFrame = 0;
    if (!neuralProcessing) return;
    const canvas = document.querySelector("#brain-canvas");
    const route = canvas?.querySelector("#process-route");
    const dot = canvas?.querySelector("#processing-traveler");
    if (route && dot) {
      const length = route.getTotalLength();
      if (length > 0) {
        const progress = ((now - brainAnimationStartedAt) % 2600) / 2600;
        const point = route.getPointAtLength(length * progress);
        dot.setAttribute("cx", point.x.toFixed(2)); dot.setAttribute("cy", point.y.toFixed(2));
      }
    }
    brainAnimationFrame = requestAnimationFrame(frame);
  };
  brainAnimationFrame = requestAnimationFrame(frame);
}

function setNeuralProcessing(active) {
  neuralProcessing = Boolean(active);
  document.documentElement.classList.toggle("neural-processing", neuralProcessing);
  if (neuralProcessing) startBrainTraveler();
  else if (brainAnimationFrame) { cancelAnimationFrame(brainAnimationFrame); brainAnimationFrame = 0; }
}

async function refreshBrainConsole() {
  const status = document.querySelector("#brain-status");
  status.textContent = "Reading Nexus's local model links…";
  document.querySelector("#inspect-brain").disabled = true;
  try {
    const selectedDomain = document.querySelector("#connection-domain").value;
    const selectedView = document.querySelector("#brain-view").value;
    const response = await fetch(`/api/dev/brain?domain=${encodeURIComponent(selectedDomain)}&view=${encodeURIComponent(selectedView)}&limit=${bridgeDetailSetting().limit}`);
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Could not read the model map.");
    renderBrainMap(data);
  } catch (error) { status.textContent = error.message; }
  finally { document.querySelector("#inspect-brain").disabled = false; }
}

function addMessage(text, role, file = null, feedbackPrompt = null, sources = null) {
  const row = document.createElement("article");
  row.className = `message ${role}`;
  const label = document.createElement("div");
  label.className = "message-label";
  label.textContent = role === "user" ? "YOU" : role === "chess" ? "NEXUS CHESS" : "NEXUS";
  const body = document.createElement("p");
  body.className = "message-body";
  body.textContent = text;
  row.append(label, body);
  if (file) {
    const link = document.createElement("a");
    link.className = "download-file";
    link.textContent = `Download ${file.name}`;
    link.href = URL.createObjectURL(new Blob([file.content], { type: "text/plain;charset=utf-8" }));
    link.download = file.name;
    row.append(link);
  }
  if (role === "assistant" && feedbackPrompt) addFeedbackControls(row, feedbackPrompt, text);
  if (Array.isArray(sources) && sources.length) {
    const list = document.createElement("div"); list.className = "message-sources";
    const label = document.createElement("span"); label.className = "message-sources-label"; label.textContent = "Sources"; list.append(label);
    sources.forEach((source) => {
      try {
        const url = new URL(source.url);
        if (!['https:', 'http:'].includes(url.protocol)) return;
        const link = document.createElement("a"); link.className = "message-source-link"; link.href = url.href; link.target = "_blank"; link.rel = "noopener noreferrer"; link.title = source.title || url.hostname; link.textContent = source.title || url.hostname;
        const domain = document.createElement("span"); domain.className = "message-source-domain"; domain.textContent = url.hostname.replace(/^www\./, "");
        link.append(domain); list.append(link);
      } catch {}
    });
    row.append(list);
  }
  messages.append(row);
  row.scrollIntoView({ behavior: "smooth", block: "end" });
  return row;
}

function savedChatsKey() { return userProfile ? `nexus-chats-${userProfile.sub}` : null; }
function memoryStorageKey() { return userProfile ? `nexus-memory-${userProfile.sub}` : "nexus-memory-local"; }
function readEnabledMemory() {
  try { return localStorage.getItem(`${memoryStorageKey()}-enabled`) === "true" ? localStorage.getItem(memoryStorageKey()) || "" : ""; }
  catch { return ""; }
}
function readSavedChats() {
  if (!savedChatsKey()) return [];
  try { const chats = JSON.parse(localStorage.getItem(savedChatsKey())); return Array.isArray(chats) ? chats : []; }
  catch { return []; }
}
function saveCurrentChat() {
  if (!userProfile || history.length === 0) return;
  const chats = readSavedChats();
  const firstUser = history.find((item) => item.role === "user");
  const title = (firstUser?.content || "New chat").split("\n")[0].slice(0, 48);
  const record = { id: activeChatId, title, messages: history, updatedAt: Date.now() };
  const index = chats.findIndex((chat) => chat.id === activeChatId);
  if (index >= 0) chats[index] = record; else chats.unshift(record);
  try { localStorage.setItem(savedChatsKey(), JSON.stringify(chats.slice(0, 100))); renderChatList(); }
  catch { document.querySelector("#save-note").textContent = "Could not save chats in this browser."; }
}
function renderChatList() {
  const list = document.querySelector("#chat-list");
  list.replaceChildren();
  readSavedChats().sort((a, b) => b.updatedAt - a.updatedAt).filter((chat) => {
    if (!chatSearchTerm) return true;
    const searchable = `${chat.title || ""} ${(chat.messages || []).map((message) => message.content || "").join(" ")}`.toLowerCase();
    return searchable.includes(chatSearchTerm);
  }).forEach((chat) => {
    const row = document.createElement("div");
    row.className = `saved-chat-row${chat.id === activeChatId ? " active" : ""}`;
    const button = document.createElement("button");
    button.className = "saved-chat";
    button.type = "button";
    const icon = document.createElement("span"); icon.textContent = "◷";
    const title = document.createElement("span"); title.textContent = chat.title || "Chat";
    button.append(icon, title);
    button.addEventListener("click", () => openSavedChat(chat.id));
    const remove = document.createElement("button");
    remove.className = "delete-chat"; remove.type = "button"; remove.textContent = "×";
    remove.title = `Delete ${chat.title || "chat"}`;
    remove.setAttribute("aria-label", `Delete chat ${chat.title || "Chat"}`);
    remove.addEventListener("click", () => deleteSavedChat(chat.id));
    row.append(button, remove); list.append(row);
  });
}
document.querySelector("#chat-search").addEventListener("input", (event) => { chatSearchTerm = event.target.value.trim().toLowerCase(); renderChatList(); });
window.addEventListener("keydown", (event) => {
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
    event.preventDefault();
    document.querySelector("#chat-search").focus();
  }
});
function deleteSavedChat(id) {
  const chat = readSavedChats().find((item) => item.id === id);
  if (!chat || !window.confirm(`Delete “${chat.title || "Chat"}”? This cannot be undone.`)) return;
  try {
    localStorage.setItem(savedChatsKey(), JSON.stringify(readSavedChats().filter((item) => item.id !== id)));
  } catch {
    document.querySelector("#save-note").textContent = "Could not delete this chat from this browser.";
    return;
  }
  if (activeChatId === id) {
    activeChatId = makeId(); history = []; chess = null; attachedFiles = [];
    messages.replaceChildren(); welcome.hidden = false; input.value = ""; refreshAttachments(); resetTrainingPanel();
  }
  renderChatList();
}
function openSavedChat(id) {
  saveCurrentChat();
  const chat = readSavedChats().find((item) => item.id === id);
  if (!chat) return;
  activeChatId = chat.id;
  history = chat.messages || [];
  messages.replaceChildren();
  let lastUserPrompt = "";
  history.forEach((item) => {
    if (item.role === "user") { lastUserPrompt = item.content; addMessage(item.content, item.role); }
    else addMessage(item.content, item.role, null, lastUserPrompt, item.sources);
  });
  welcome.hidden = history.length > 0;
  resetTrainingPanel();
  renderChatList();
}

function setSignedIn(profile) {
  userProfile = profile;
  document.querySelector("#google-signin").hidden = Boolean(profile);
  const signed = document.querySelector("#signed-in");
  signed.hidden = !profile;
  signed.replaceChildren();
  if (profile) {
    if (profile.picture) { const avatar = document.createElement("img"); avatar.src = profile.picture; avatar.alt = ""; signed.append(avatar); }
    const meta = document.createElement("span"); meta.className = "user-meta"; meta.textContent = profile.name || profile.email || "Signed in"; signed.append(meta);
    document.querySelector("#image-open").disabled = false;
    document.querySelector("#save-note").textContent = "Chats save on this device while signed in.";
    personality = localStorage.getItem(`nexus-personality-${profile.sub}`) || "";
    renderChatList();
  } else {
    document.querySelector("#image-open").disabled = true;
    document.querySelector("#save-note").textContent = "Sign in to save chats on this device.";
    document.querySelector("#chat-list").replaceChildren();
    personality = "";
  }
}

async function handleGoogleCredential(response) {
  try {
    const result = await fetch("/api/auth/google", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ credential: response.credential }) });
    const data = await result.json();
    if (!result.ok) throw new Error(data.error || "Sign-in failed.");
    setSignedIn(data.user);
  } catch (error) {
    document.querySelector("#save-note").textContent = `${error.message} Check your authorized site address in Google Cloud.`;
  }
}

let googleInitialized = false;
function initializeGoogle() {
  if (googleInitialized) return;
  if (!window.google?.accounts?.id) { window.setTimeout(initializeGoogle, 500); return; }
  window.google.accounts.id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: handleGoogleCredential, auto_select: false });
  window.google.accounts.id.renderButton(document.querySelector("#google-signin"), { type: "standard", theme: "outline", size: "medium", text: "signin_with", shape: "rectangular", width: 220 });
  googleInitialized = true;
}
initializeGoogle();

/* Images are merged only on request: the first one is the background, the others are cut out and placed on it. */
async function combineAttachedImages(text) {
  if (imageGenerating) return;
  const files = attachedFiles.filter((file) => file.image);
  if (!/\bcombin(?:e|d)\b/i.test(text) || files.length < 2) { addMessage("Attach 2 or more images and type “combine these images”.", "assistant"); return; }
  if (!userProfile) { addMessage("Sign in to use the local image tool.", "assistant"); return; }
  const tier = text.match(/\/Image(VHH|VH|VL|SHR|MX|UR|L|M|H)\b/i)?.[1]?.toUpperCase() || "VHH";
  if (!planAllows(IMAGE_TIER_PLAN[tier])) { blockedInChat(lockedText(`/Image${tier}`, IMAGE_TIER_PLAN[tier])); return; }
  welcome.hidden = true; addMessage(`${text}\nAttached: ${files.map((f) => f.name).join(", ")}`, "user");
  input.value = ""; imageGenerating = true; setBusy(true);
  try {
    const size = IMAGE_TIERS[tier], canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
    const sources = await Promise.all(files.map((f) => createImageBitmap(f.image)));
    drawCover(canvas, sources[0], sources[0].width, sources[0].height);
    const at = text.match(/\bat\s+(\d{1,3})\s*,\s*(\d{1,3})\b/i), spot = at ? [at[1] / 100, at[2] / 100] : placementFor(text);
    for (let slot = 0; slot < sources.length - 1; slot++) await paintElement(canvas, { source: sources[slot + 1] }, spot, slot, sources.length - 1);
    const row = addMessage(`Combined ${files.length} images.`, "assistant"), preview = document.createElement("div");
    preview.className = "generated-image-preview";
    mountPixelImage(preview, canvas, { alt: "Combined image", interactive: false, filename: `nexus-combined-${size}x${size}.png` }); row.append(preview);
    attachedFiles = []; refreshAttachments(); saveCurrentChat();
  } catch (error) { addMessage(`Could not combine those images: ${error.message}`, "assistant"); }
  finally { imageGenerating = false; setBusy(false); }
}

function refreshAttachments() {
  attachment.replaceChildren();
  attachment.hidden = attachedFiles.length === 0;
  attachedFiles.forEach((file, index) => {
    const chip = document.createElement("span"); chip.className = "file-chip"; chip.textContent = file.name;
    const remove = document.createElement("button"); remove.type = "button"; remove.setAttribute("aria-label", `Remove ${file.name}`); remove.textContent = "×";
    remove.addEventListener("click", () => { attachedFiles.splice(index, 1); refreshAttachments(); });
    chip.append(remove); attachment.append(chip);
  });
}
fileInput.addEventListener("change", async () => {
  for (const file of fileInput.files) {
    if (file.type.startsWith("image/")) {
      if (file.size > 25_000_000) addMessage(`${file.name} is over the 25 MB image limit.`, "assistant");
      else attachedFiles.push({ name: file.name, content: "", image: file });
      continue;
    }
    if (file.size > 1_000_000) { addMessage(`${file.name} is over the 1 MB limit.`, "assistant"); continue; }
    attachedFiles.push({ name: file.name, content: await file.text() });
  }
  refreshAttachments(); fileInput.value = "";
});

function setBusy(busy) {
  sendButton.disabled = busy;
  document.querySelector("#generate-file").disabled = busy;
  document.querySelector("#run-test").disabled = busy || !testCategory;
  document.querySelector("#run-training").disabled = busy;
}
function resetTrainingPanel() {
  testCategory = null;
  devTicket = null;
  trainCategory = null;
  document.querySelector("#dev-panel").hidden = true;
  document.querySelector("#train-controls").hidden = true;
  document.querySelector("#modality-training").hidden = true;
  document.querySelector("#learning-review").replaceChildren();
  document.querySelector("#feedback-generated").value = "";
  document.querySelector("#feedback-corrected").value = "";
  document.querySelector("#test-controls").hidden = true;
  document.querySelector("#test-results").replaceChildren();
  document.querySelector("#bridge-quiz").replaceChildren(); document.querySelector("#bridge-quiz").hidden = true;
  document.querySelector("#run-test").hidden = false; bridgeQuizSession = null;
  document.querySelector("#website-training-status").textContent = "Auto website searches the web for a fresh public page. New text waits for your review.";
  document.querySelector("#training-help").textContent = "Sources are checked for useful text, duplicates, and size, then held for your approval. Nothing updates model weights until you approve it and run training.";
  document.querySelector("#train-target-label").textContent = "Training token target";
  document.querySelector("#train-epochs-label").hidden = false;
  document.querySelector("#test-target-label").textContent = "Generation token budget";
  document.querySelector("#training-status").textContent = "";
}

function updateTrainingSourceUI() {
  const mode = document.querySelector("#training-source-mode").value;
  document.querySelector("#website-trainer-fields").hidden = mode !== "website";
  document.querySelector("#auto-trainer-fields").hidden = mode !== "auto";
  document.querySelector("#learn-file-fields").hidden = mode !== "file";
  document.querySelector("#feedback-training-fields").hidden = mode !== "feedback";
  document.querySelector("#run-training").textContent = mode === "approved" ? "Train approved data" : mode === "feedback" ? "Feedback Train" : mode === "file" ? "Choose file to learn" : mode === "list" ? "Get next listed website" : mode === "website" ? "Review website" : "Search and review website";
  document.querySelector("#learn-file-category").value = trainCategory || "Talking";
  const isWords = trainCategory === "Words";
  document.querySelector("#training-source-mode").disabled = isWords || trainCategory === "Image" || trainCategory === "Sound";
}

function renderLearningReview(item, reset = true) {
  const root = document.querySelector("#learning-review");
  if (reset) root.replaceChildren();
  const card = document.createElement("article");
  card.className = "learning-review-card";
  const title = document.createElement("strong");
  title.textContent = `${item.domain} · Review before learning`;
  const source = document.createElement("p");
  source.className = "dev-hint";
  source.textContent = `${item.source} · ${Number(item.words || 0).toLocaleString()} words · quality check ${item.quality ?? "passed"}/100`;
  const preview = document.createElement("pre");
  preview.textContent = `${item.preview || ""}${item.characters > 1800 ? "\n…preview shortened…" : ""}`;
  const actions = document.createElement("div");
  actions.className = "learning-review-actions";
  const approve = document.createElement("button"); approve.className = "upload-button"; approve.type = "button"; approve.textContent = "Approve for training";
  const reject = document.createElement("button"); reject.className = "upload-button"; reject.type = "button"; reject.textContent = "Discard";
  approve.addEventListener("click", () => handleReviewAction("approve", item.id, card));
  reject.addEventListener("click", () => handleReviewAction("reject", item.id, card));
  actions.append(approve, reject); card.append(title, source, preview, actions); root.prepend(card);
}

async function refreshLearningReview() {
  try {
    const response = await fetch("/api/dev/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, action: "list" }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not load the review list.");
    document.querySelector("#learning-review").replaceChildren();
    data.pending.forEach((item) => renderLearningReview(item, false));
    document.querySelector("#website-training-status").textContent = `${data.pending.length} item(s) waiting for review · ${data.approvedCount} approved · ${data.verifiedExamples} corrected answer(s) saved.`;
  } catch (error) { document.querySelector("#website-training-status").textContent = error.message; }
}

async function handleReviewAction(action, id, card) {
  try {
    const response = await fetch("/api/dev/review", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, action, id }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not update this review.");
    if (action === "approve") {
      card.querySelector(".learning-review-actions").replaceChildren();
      const note = document.createElement("p"); note.className = "dev-hint"; note.textContent = "Approved and queued. The Transformer has not changed yet.";
      const train = document.createElement("button"); train.className = "upload-button"; train.type = "button"; train.textContent = "Train this approved data";
      train.addEventListener("click", async () => { document.querySelector("#training-source-mode").value = "approved"; updateTrainingSourceUI(); await runTraining(); });
      card.querySelector(".learning-review-actions").append(note, train);
      document.querySelector("#website-training-status").textContent = `Approved ${data.source}. Choose “Train approved data” when you are ready to update the model.`;
    } else { card.remove(); document.querySelector("#website-training-status").textContent = "The item was discarded and will not be added to training data."; }
  } catch (error) { document.querySelector("#website-training-status").textContent = error.message; }
}

async function showFeedbackAnswer() {
  const prompt = document.querySelector("#feedback-prompt").value.trim();
  if (!prompt) { document.querySelector("#website-training-status").textContent = "Enter a prompt first."; return; }
  setBusy(true); document.querySelector("#feedback-generated").value = "NEXUS is answering…";
  try {
    const recent = history.slice(-15).map((item) => `${item.role === "user" ? "User" : "Nexus"}: ${item.text}`).join("\n");
    const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, context: recent, category: trainCategory || "Talking", model: selectedModel, effort: codeEffort }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "NEXUS could not answer this prompt.");
    document.querySelector("#feedback-generated").value = data.reply || "";
    document.querySelector("#website-training-status").textContent = "Review the answer, then type the correction you want it to remember.";
  } catch (error) { document.querySelector("#feedback-generated").value = ""; document.querySelector("#website-training-status").textContent = error.message; }
  finally { setBusy(false); }
}

async function saveFeedbackAnswer() {
  const prompt = document.querySelector("#feedback-prompt").value.trim();
  const generated = document.querySelector("#feedback-generated").value.trim();
  const corrected = document.querySelector("#feedback-corrected").value.trim();
  if (!generated || !corrected) { document.querySelector("#website-training-status").textContent = "Show NEXUS’s answer and enter your corrected answer first."; return; }
  setBusy(true);
  try {
    const response = await fetch("/api/dev/feedback", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, prompt, generated, corrected }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not save the correction.");
    document.querySelector("#website-training-status").textContent = data.message;
    document.querySelector("#feedback-corrected").value = "";
  } catch (error) { document.querySelector("#website-training-status").textContent = error.message; }
  finally { setBusy(false); }
}

async function learnSelectedFile(event) {
  const file = event.target.files?.[0]; if (!file) return;
  const status = document.querySelector("#website-training-status");
  try {
    if (file.size > 1_000_000) throw new Error("Choose a file up to 1 MB.");
    setBusy(true); status.textContent = `Reading ${file.name} for your review…`;
    const response = await fetch("/api/dev/learn-file", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, category: trainCategory || "Talking", name: file.name, text: await file.text() }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not read that file.");
    renderLearningReview(data); status.textContent = data.message;
  } catch (error) { status.textContent = error.message; }
  finally { setBusy(false); event.target.value = ""; }
}

function commandFields(command) {
  return command.match(/^\/(Train|Test)\/(Scripting|File|Talking|Words|Image|Sound)(?:\/Amount(?:\/?|\()([1-9]\d?)[)]?)?\/Code66552$/i);
}
async function sendDevCommand(command) {
  const match = commandFields(command);
  const type = match?.[1]?.toLowerCase();
  const amountInput = document.querySelector(type === "test" ? "#test-times" : "#train-times");
  const selectedAmount = Math.floor(Number(match?.[3] || amountInput.value || 1));
  const amount = Math.min(50, Math.max(1, selectedAmount));
  setBusy(true);
  try {
    const level = type === "test" ? document.querySelector("#test-level").value : document.querySelector("#train-level").value;
    const response = await fetch("/api/dev-command", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ command, level, amount }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Command failed.");
    devTicket = data.ticket;
    input.value = "";
    document.querySelector("#dev-panel").hidden = false;
    document.querySelector("#train-controls").hidden = data.type !== "train";
    document.querySelector("#modality-training").hidden = !(data.type === "train" && ["Image", "Sound"].includes(data.category));
    document.querySelector("#train-image-model").hidden = !(data.type === "train" && data.category === "Image");
    document.querySelector("#online-image-train").hidden = !(data.type === "train" && data.category === "Image");
    document.querySelector("#test-controls").hidden = data.type !== "test";
    trainCategory = data.type === "train" ? data.category : null;
    testCategory = data.type === "test" ? data.category : null;
    if (data.type === "train") {
      document.querySelector("#training-source-mode").value = "auto";
      updateTrainingSourceUI();
    }
    document.querySelector("#test-results").replaceChildren();
    document.querySelector("#bridge-quiz").replaceChildren(); document.querySelector("#bridge-quiz").hidden = true;
    document.querySelector("#run-test").hidden = false; bridgeQuizSession = null;
    if (data.type === "train") {
      document.querySelector("#train-level").value = data.level;
      document.querySelector("#train-times").value = data.amount;
      document.querySelector("#train-epochs-label").hidden = false;
      updateTokenAmount();
      if (data.category === "Image" || data.category === "Sound") {
        const picker = document.querySelector("#asset-training-input");
        picker.accept = data.category === "Image" ? "image/png,image/jpeg,image/webp,image/gif,image/svg+xml" : "audio/wav,audio/mpeg,audio/ogg,audio/webm,audio/flac,audio/mp4";
        document.querySelector("#train-epochs-label").hidden = true;
        document.querySelector("#train-target-label").textContent = data.category === "Image" ? "Image limit" : "Sound limit";
        document.querySelector("#website-training-status").textContent = `Choose up to 2,000 ${data.category.toLowerCase()} files to add prompt-word links.`;
        document.querySelector("#training-help").textContent = data.category === "Image" ? "Uploads and Online Train save labeled image references with a 16×16 color sketch. Press Train image model (or leave the Online Train box ticked) to teach Nexus the saved references; choosing files alone does not train." : "Each file is stored locally and limited to 25 MB as a searchable reference.";
        document.querySelector("#asset-training-status").textContent = data.category === "Image" ? "Upload labeled examples or use Online Train, then train the image model." : `${data.category} references will be saved locally.`;
      } else if (data.category === "Words") {
        document.querySelector("#train-target-label").textContent = "Word target";
        document.querySelector("#train-epochs-label").hidden = true;
        document.querySelector("#website-training-status").textContent = "Words mode uses fresh examples from NEXUS’s local training corpus.";
        document.querySelector("#training-help").textContent = "Each word gets at least three distinct training examples, more for selected multi-meaning words, and a separate held-out test example. Bridge links stay unchanged until NEXUS answers a test correctly. This Words quiz is separate from the Talking, Scripting, and File Transformer models.";
      } else {
        document.querySelector("#website-training-status").textContent = "Choose a source. Website and file material is staged first for your approval.";
        document.querySelector("#training-help").textContent = "NEXUS filters and checks new text, but waits for you to approve it before adding it to the training corpus.";
      }
      document.querySelector("#training-status").textContent = `Ready to train ${data.category}. Choose the size and amount, then click Train.`;
    } else {
      testAmount = data.amount;
      document.querySelector("#test-level").value = data.level;
      document.querySelector("#test-times").value = data.amount;
      updateTestTokenAmount();
      if (data.category === "Words") {
        document.querySelector("#run-test").hidden = true;
        document.querySelector("#test-target-label").textContent = "Bridge questions";
        document.querySelector("#training-status").textContent = `Starting a ${data.questionCount}-question bridge test. NEXUS will guess each word and stay on missed questions.`;
        await startBridgeQuiz();
      } else {
        document.querySelector("#test-mode-label").textContent = `${data.category} · ${data.amount} run${data.amount === 1 ? "" : "s"}`;
        document.querySelector("#training-status").textContent = `Test mode ready for ${data.category}. Enter a prompt and submit it to run the test.`;
      }
    }
  } catch (error) { addMessage(error.message, "assistant"); }
  finally { setBusy(false); }
}

function updateTokenAmount() {
  const level = document.querySelector("#train-level").value;
  const amountInput = document.querySelector("#train-times");
  const amount = Math.min(50, Math.max(1, Math.floor(Number(amountInput.value) || 1)));
  amountInput.value = amount;
  const wordMode = trainCategory === "Words";
  if (trainCategory === "Image" || trainCategory === "Sound") {
    document.querySelector("#train-target-label").textContent = trainCategory === "Image" ? "Image limit" : "Sound limit";
    document.querySelector("#train-token-amount").textContent = "2,000";
    return;
  }
  document.querySelector("#train-target-label").textContent = wordMode ? "Word target" : "Training token target";
  const total = wordMode ? Math.min(1500, bridgeWordTargets[level] * amount) : Math.min(10_000_000, trainingTokens[level] * amount);
  document.querySelector("#train-token-amount").textContent = total.toLocaleString();
}

function updateTestTokenAmount() {
  const level = document.querySelector("#test-level").value;
  const amountInput = document.querySelector("#test-times");
  const amount = Math.min(50, Math.max(1, Math.floor(Number(amountInput.value) || 1)));
  amountInput.value = amount;
  const wordMode = testCategory === "Words";
  document.querySelector("#test-target-label").textContent = wordMode ? "Bridge questions" : "Generation token budget";
  const total = wordMode ? Math.min(50, bridgeTestCounts[level] * amount) : testTokens[level] * amount;
  document.querySelector("#test-token-amount").textContent = total.toLocaleString();
}

async function runTraining() {
  const category = trainCategory;
  if (!category) return;
  const amount = Math.min(50, Math.max(1, Math.floor(Number(document.querySelector("#train-times").value) || 1)));
  const level = document.querySelector("#train-level").value;
  const epochs = Math.min(20, Math.max(1, Math.floor(Number(document.querySelector("#train-epochs").value) || 1)));
  document.querySelector("#train-epochs").value = epochs;
  if (category === "Image" || category === "Sound") {
    document.querySelector("#asset-training-status").textContent = `Choose up to 2,000 ${category.toLowerCase()} reference files. Each is limited to 25 MB.`;
    document.querySelector("#asset-training-input").click();
    return;
  }
  if (category === "Words") {
    const targetWords = Math.min(1500, bridgeWordTargets[level] * amount);
    setBusy(true);
      document.querySelector("#training-status").textContent = `Preparing up to ${targetWords.toLocaleString()} words with fresh examples…`;
    document.querySelector("#website-training-status").textContent = "Scanning the local English, scripting, and file corpora for unused examples.";
    try {
      const response = await fetch("/api/dev/train", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, category, level, amount, epochs }) });
      const data = await response.json(); if (!response.ok) throw new Error(data.error || "Words training failed.");
      document.querySelector("#training-status").textContent = `Words · ${data.level} · prepared ${data.preparedWords.toLocaleString()} / ${data.requestedWords.toLocaleString()} words · ${data.trainingExamples.toLocaleString()} unique training examples · ${data.minimumExamplesPerWord}–${data.maximumExamplesPerWord} examples per word · ${data.queuedQuestions.toLocaleString()} held-out questions queued · worker budget ${data.workers}/${data.availableCores} cores (60% target) · ${data.milliseconds.toLocaleString()} ms.`;
      document.querySelector("#website-training-status").textContent = data.shortfall ? `The local corpus had ${data.preparedWords.toLocaleString()} eligible words; no examples were repeated. Use /Test/Words to begin the supervised bridge test.` : "Three examples were saved for each word. Bridge weights have not changed yet; use /Test/Words to verify them.";
    } catch (error) { addMessage(error.message, "assistant"); }
    finally { setBusy(false); }
    return;
  }
  const sourceMode = document.querySelector("#training-source-mode").value;
  if (sourceMode === "file") { document.querySelector("#learn-file-input").click(); return; }
  if (sourceMode === "feedback") { document.querySelector("#website-training-status").textContent = "Feedback Train lets you compare NEXUS’s answer with your corrected version."; return; }
  const tokenAmount = Math.min(10_000_000, trainingTokens[level] * amount * epochs);
  if (sourceMode === "approved" && tokenAmount > 500_000 && !window.confirm("This could take long, make your computer slow. Are you sure you want to continue?")) return;
  setBusy(true);
  const staging = ["auto", "website", "list"].includes(sourceMode);
  document.querySelector("#training-status").textContent = staging ? "Getting a page ready for review…" : "Training on data you approved…";
  document.querySelector("#website-training-status").textContent = staging ? "Fetching and checking the source. It will wait for review before joining the corpus." : "Running the local Transformer trainer on approved data.";
  try {
    const response = await fetch("/api/dev/train", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, category, level, amount, epochs, sourceMode, websiteUrl: document.querySelector("#training-website-url").value.trim(), searchQuery: document.querySelector("#training-search-query").value.trim() }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Training failed.");
    if (data.staged) {
      renderLearningReview(data.website);
      document.querySelector("#training-status").textContent = "Waiting for review. NEXUS has not learned this source yet.";
      document.querySelector("#website-training-status").textContent = `${data.website.source} · ${data.website.words.toLocaleString()} words · quality ${data.website.quality}/100 · staged for review.`;
      return;
    }
    const update = `${Number(data.usableTokensAdded || 0).toLocaleString()} usable tokens kept · ${Number(data.discardedTokens || 0).toLocaleString()} unmapped tokens discarded`;
    const website = "Trained on previously approved learning data. New sources still wait for your review.";
    const transformer = data.transformer ? ` · ${data.transformer.architecture}: ${data.transformer.parameters.toLocaleString()} trainable params, ${data.transformer.activeVocabularySize.toLocaleString()} active vocab items, context ${data.transformer.contextLength}, train/validation loss ${data.transformer.trainLoss?.toFixed(3) ?? "n/a"}/${data.transformer.validationLoss?.toFixed(3) ?? "n/a"}, perplexity ${data.transformer.validationPerplexity?.toFixed(1) ?? "n/a"}, exact next-token accuracy ${data.transformer.exactNextTokenAccuracy === null ? "n/a" : `${(100 * data.transformer.exactNextTokenAccuracy).toFixed(2)}%`}, ${data.transformer.tokensProcessed.toLocaleString()} optimizer token exposures at ${data.transformer.throughput.toLocaleString()} tok/s on ${data.transformer.backend}` : "";
    document.querySelector("#training-status").textContent = `${data.category} · ${data.level} · ${data.amount} pass${data.amount === 1 ? "" : "es"} · requested target ${data.requestedTokens.toLocaleString()} · ${update} · ${Number(data.totalUsableTokens || 0).toLocaleString()} usable total counted · ${data.contexts.toLocaleString()} contexts · ${data.milliseconds.toLocaleString()} ms${transformer}`;
    document.querySelector("#website-training-status").textContent = website;
  } catch (error) { addMessage(error.message, "assistant"); }
  finally { setBusy(false); }
}

async function submitMessage(text) {
  const cleanText = text.trim();
  if (!cleanText && !attachedFiles.length) return;
  if (handleAnimateCommand(cleanText)) return;
  if (attachedFiles.some((file) => file.image)) { await combineAttachedImages(cleanText); return; }
  if (/^\/Dev$/i.test(cleanText)) { input.value = ""; openSettings(); document.querySelector("#dev-console-title").scrollIntoView({ behavior: "smooth", block: "start" }); return; }
  if (/^\/(Train|Test)\//i.test(cleanText)) { await sendDevCommand(cleanText); return; }
  if (/^\/Chess$/i.test(cleanText)) { startChess(); input.value = ""; return; }
  const songCommand = cleanText.match(/^\/Song:\s*(.*)$/i);
  if (songCommand) {
    if (!planAllows(FEATURE_PLAN.song)) { blockedInChat(lockedText("Making songs", FEATURE_PLAN.song)); return; }
    createSongInChat(songCommand[1]); input.value = ""; return;
  }
  const imageCommand = cleanText.match(/^\/Image(VHH|VH|VL|SHR|MX|UR|L|M|H)?(?::\s*|\s+|$)([\s\S]*)$/i);
  if (imageCommand) {
    if (imageGenerating) return;
    const tierKey = imageCommand[1] ? imageCommand[1].toUpperCase() : null, tier = resolveImageTier(tierKey), needed = IMAGE_TIER_PLAN[tier];
    if (!planAllows(needed)) { blockedInChat(lockedText(`/Image${tier} (${IMAGE_TIERS[tier]}×${IMAGE_TIERS[tier]})`, needed)); return; }
    createImageInChat(imageCommand[2].trim(), tierKey); input.value = ""; return;
  }
  const modelNeed = modelPlanNeed(selectedModel);
  if (modelNeed && !planAllows(modelNeed)) {
    const locked = selectedModel; setSelectedModel("Nexus 1.0");
    blockedInChat(`${lockedText(locked, modelNeed)} I switched you back to Nexus 1.0, so press Enter to send your message there.`); return;
  }
  const fileRequest = detectFileRequest(cleanText);
  if (fileRequest) {
    if (!fileRequest.supported) { addMessage(`Nexus cannot create a genuine ${fileRequest.extension.toUpperCase()} file with the current local tools. Choose a text-based format such as TXT, Markdown, HTML, CSS, JavaScript, Lua, Python, JSON, CSV, XML, YAML, TOML, INI, or LOG.`, "assistant"); input.value = ""; return; }
    const filename = cleanText.match(/\b(?:called|named)\s+["']?([\w-]+)(?:\.[a-z0-9]+)?/i)?.[1];
    const sourceName = attachedFiles[0]?.name.replace(/\.[^.]+$/, "");
    const editRequest = attachedFiles.length > 0 && /\b(?:edit|update|convert|fix|rewrite|refactor|change|modify|clean up)\b/i.test(cleanText);
    await generateFile(cleanText, `${filename || (editRequest && sourceName ? `${sourceName}-edited` : "nexus-generated")}.${fileRequest.extension}`);
    return;
  }
  if (selectedModel === "Nexus Code" && isCodeTaskRequest(cleanText) && !canStartCodeRequest(cleanText, codeEffort)) return;
  if (testCategory && !document.querySelector("#test-controls").hidden && cleanText) { await runTest(cleanText); return; }
  welcome.hidden = true;
  const userContent = cleanText || "Look at this file.";
  const attachmentText = attachedFiles.map((file) => `\n\n[File ${file.name}]\n${file.content}`).join("");
  const messageContent = `${userContent}${attachmentText}`;
  addMessage(userContent + (attachedFiles.length ? `\nAttached: ${attachedFiles.map((f) => f.name).join(", ")}` : ""), "user");
  history.push({ role: "user", content: messageContent });
  saveCurrentChat();
  const recent = history.slice(-15).map((item) => `${item.role === "user" ? "User" : "Nexus"}: ${item.content}`).join("\n").slice(-18000);
  const prompt = messageContent;
  input.value = ""; input.style.height = "auto"; setBusy(true);
  const generationStartedAt = performance.now();
  const liveSearch = isLiveSearchRequest(userContent);
  const typingRow = addTypingIndicator(liveSearch ? "Searching the web" : reasoningLevel !== "Off" ? `Reasoning · ${reasoningCapText()}` : selectedModel === "Nexus Code" ? `Nexus Code · ${codeEffort} effort` : "Generating word by word", selectedModel === "Nexus Minis" && !liveSearch);
  setNeuralProcessing(true);
  try {
    const response = await fetch("/api/chat", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt, context: recent, memory: readEnabledMemory(), feedback: readResponseFeedback().slice(-60), personality, category: "Talking", model: selectedModel, effort: codeEffort, reasoning: reasoningLevel === "Off" ? null : reasoningLevel }) });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || "Generation failed.");
    if (data.model === "Nexus Code" && data.effort) recordCodeUsage(data.codeTokensUsed || estimateCodeRequest(messageContent, data.effort));
    const reply = data.reply;
    const replyRow = addMessage(reply, "assistant", null, messageContent, data.sources);
    if (data.webConsensus?.websitesCompared) { const note = document.createElement("p"); note.className = "correction-note"; note.textContent = `Compared ${data.webConsensus.websitesCompared} websites; the strongest overlap appeared across ${data.webConsensus.agreementCount} sources.`; const sourceRow = replyRow.querySelector(".message-sources"); if (sourceRow) replyRow.insertBefore(note, sourceRow); else replyRow.append(note); }
    if (data.model === "Nexus Minis") { const note = document.createElement("p"); note.className = "correction-note"; const judge = data.pipeline?.minis; note.textContent = `Nexus Minis compared ${judge?.candidates ?? data.candidateCount} drafts and judged request fit, structure, grammar${judge?.scoreBreakdown?.judgedWithSources ? ", source support" : ""}, and agreement. Score: ${judge?.bestScore ?? "n/a"}/100.`; replyRow.append(note); }
    if (data.model === "Nexus Code") { const note = document.createElement("p"); note.className = "correction-note"; note.textContent = data.codeSyntaxValid === null ? "Nexus Code · answered in natural language using the Talking model." : `Nexus Code · ${data.effort} effort · ${data.codeEngine}. ${data.codeSyntaxValid === true ? "Passed the local syntax check." : "Syntax could not be confirmed."} Review before running.`; replyRow.append(note); }
    if (data.reasoning) addReasoningNote(replyRow, data.reasoning);
    if (data.correctedPrompt) {
      const correction = document.createElement("p"); correction.className = "correction-note"; correction.textContent = `Spelling guess: ${data.correctedPrompt}`;
      const feedbackBar = replyRow.querySelector(".feedback-bar");
      if (feedbackBar) replyRow.insertBefore(correction, feedbackBar); else replyRow.append(correction);
    }
    history.push({ role: "assistant", content: reply, ...(Array.isArray(data.sources) && data.sources.length ? { sources: data.sources } : {}) });
    saveCurrentChat();
    attachedFiles = []; refreshAttachments();
  } catch (error) { addMessage(error.message, "assistant"); }
  finally {
    setNeuralProcessing(false);
    const remaining = Math.max(0, 420 - (performance.now() - generationStartedAt));
    if (remaining) await new Promise((resolve) => window.setTimeout(resolve, remaining));
    if (typingRow.classList.contains("mini-mode")) { typingRow.classList.add("mini-disappear"); await new Promise((resolve) => window.setTimeout(resolve, 160)); }
    typingRow.remove(); setBusy(false); input.focus();
  }
}

async function startBridgeQuiz() {
  const container = document.querySelector("#bridge-quiz");
  container.hidden = false;
  container.replaceChildren();
  container.textContent = "Loading saved bridge questions…";
  try {
    const level = document.querySelector("#test-level").value;
    const amount = Math.min(50, Math.max(1, Math.floor(Number(document.querySelector("#test-times").value) || testAmount)));
    const response = await fetch("/api/bridge/start", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, category: "Words", level, amount }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Could not start the bridge test.");
    bridgeQuizSession = data;
    renderBridgeQuiz(data);
  } catch (error) { container.replaceChildren(); const message = document.createElement("p"); message.className = "bridge-feedback wrong"; message.textContent = error.message; container.append(message); }
}
function renderBridgeQuiz(data, feedback = "") {
  const container = document.querySelector("#bridge-quiz");
  container.hidden = false; container.replaceChildren();
  const heading = document.createElement("h3");
  const status = document.createElement("p"); status.className = "bridge-feedback";
  if (data.complete) {
    heading.textContent = "Bridge test complete";
    status.classList.add("correct"); status.textContent = `NEXUS solved ${data.score.correct} questions. Correct paths gain weight; incorrect guesses lose weight and stay on the same question.`;
    container.append(heading, status); return;
  }
  heading.textContent = `Neural bridge test · question ${data.index} of ${data.total}`;
  const prompt = document.createElement("p"); prompt.className = "bridge-question"; prompt.textContent = data.question?.prompt || "No question is available.";
  const note = document.createElement("p"); note.className = "dev-hint"; note.textContent = `NEXUS will choose from ${data.question?.optionCount || 0} words. If it misses, it stays on this question and tries another choice.`;
  const guess = document.createElement("button"); guess.type = "button"; guess.className = "bridge-guess-button"; guess.textContent = feedback && data.lastGuess ? "NEXUS: Try another answer" : "NEXUS: Choose an answer";
  guess.addEventListener("click", () => submitBridgeGuess(guess));
  if (feedback) { status.textContent = feedback; status.classList.add(feedback.includes("Correct;") ? "correct" : "wrong"); }
  container.append(heading, prompt, note, guess, status);
}
async function submitBridgeGuess(button) {
  if (!bridgeQuizSession?.question) return;
  button.disabled = true;
  try {
    const response = await fetch("/api/bridge/answer", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, sessionId: bridgeQuizSession.sessionId, questionId: bridgeQuizSession.question.id }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Bridge guess failed.");
    bridgeQuizSession = data;
    if (data.correct) renderBridgeQuiz(data, `NEXUS chose “${data.guess}”. Correct; its verified bridge changed.`);
    else renderBridgeQuiz(data, `NEXUS chose “${data.guess}”. That was not correct. It stayed on this question and lowered that guess link's weight.`);
  } catch (error) { const status = document.createElement("p"); status.className = "bridge-feedback wrong"; status.textContent = error.message; button.after(status); button.disabled = false; }
}

async function runTest(prompt = input.value.trim(), addPrompt = true) {
  if (testCategory === "Words") { await startBridgeQuiz(); return; }
  if (!testCategory || !prompt) { input.focus(); return; }
  lastTestPrompt = prompt;
  if (addPrompt) addMessage(prompt, "user");
  if (input.value.trim() === prompt) input.value = "";
  const results = document.querySelector("#test-results"); results.replaceChildren(); setBusy(true);
  const start = performance.now();
  try {
    const amount = Math.min(50, Math.max(1, Math.floor(Number(document.querySelector("#test-times").value) || testAmount)));
    const level = document.querySelector("#test-level").value;
    const epochs = Math.min(20, Math.max(1, Math.floor(Number(document.querySelector("#test-epochs").value) || 1)));
    document.querySelector("#test-epochs").value = epochs;
    if (testTokens[level] * amount * epochs > 500_000 && !window.confirm("This could take long, make your computer slow. Are you sure you want to continue?")) return;
    const response = await fetch("/api/test", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, prompt, category: testCategory, level, amount, epochs }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "Test failed.");
    const elapsed = ((performance.now() - start) / 1000).toFixed(2);
    const metrics = document.createElement("div"); metrics.className = "test-metrics";
    const scoreLabel = data.category === "Scripting" ? "Script" : data.category;
    const evalMetrics = data.validationLoss === null ? "" : ` · train/validation loss: ${data.trainingLoss?.toFixed(3) ?? "n/a"}/${data.validationLoss.toFixed(3)} · perplexity: ${data.perplexity?.toFixed(1) ?? "n/a"} · exact next-token accuracy: ${data.exactNextTokenAccuracy === null ? "n/a" : `${(100 * data.exactNextTokenAccuracy).toFixed(2)}%`} · tool-tag accuracy: ${data.toolTagAccuracy === null ? "n/a" : `${(100 * data.toolTagAccuracy).toFixed(2)}%`}`;
    metrics.textContent = `Model: ${data.modelUsed} · Time taken: ${elapsed}s · Generation budget: ${data.generationBudgetTotal.toLocaleString()} · Prompt tokens: ${data.promptTokens.toLocaleString()} · Context tokens: ${data.contextTokens.toLocaleString()} · Sampled tokens: ${data.generatedTokens.toLocaleString()} at ${data.tokensPerSecond.toLocaleString()} tok/s · Total processed: ${data.tokensUsed.toLocaleString()} · Estimated ${scoreLabel.toLowerCase()} fit: ${data.score}% (not a correctness check)${evalMetrics}`;
    const output = document.createElement("pre"); output.className = "test-output"; output.textContent = data.output;
    const download = document.createElement("button"); download.className = "test-again"; download.type = "button"; download.textContent = "Download test output";
    download.addEventListener("click", () => {
      const ext = testCategory === "Scripting" ? (prompt.toLowerCase().includes("lua") ? ".lua" : ".js") : ".txt";
      const blobUrl = URL.createObjectURL(new Blob([data.output], { type: "text/plain;charset=utf-8" }));
      const link = document.createElement("a"); link.href = blobUrl; link.download = `nexus-${testCategory.toLowerCase()}-test${ext}`; link.click(); URL.revokeObjectURL(blobUrl);
    });
    const again = document.createElement("button"); again.className = "test-again"; again.type = "button"; again.textContent = "Test again"; again.addEventListener("click", () => runTest(lastTestPrompt, false));
    results.append(metrics, output, download, again);
  } catch (error) { const message = document.createElement("p"); message.textContent = error.message; results.append(message); }
  finally { setBusy(false); }
}

async function generateFile(promptOverride = null, suggestedFilename = null) {
  const prompt = promptOverride ?? input.value.trim(); if (!prompt) { input.focus(); return; }
  const outputFilename = suggestedFilename || filenameInput.value || "nexus-output.js";
  const codeFile = /\.(?:js|mjs|cjs|lua|ts|tsx|jsx|py)$/i.test(outputFilename);
  if (selectedModel === "Nexus Code" && codeFile && !canStartCodeRequest(prompt, codeEffort)) return;
  if (suggestedFilename) filenameInput.value = suggestedFilename;
  welcome.hidden = true; addMessage(promptOverride ? prompt : `Generate file: ${prompt}`, "user"); setBusy(true);
  const typingRow = addTypingIndicator("Preparing a downloadable file");
  if (selectedModel === "Nexus Code") setNeuralProcessing(true);
  try {
    const sourceFiles = attachedFiles.map((file) => `\n\n[Source file ${file.name}]\n${file.content}`).join("");
    const generationPrompt = `${prompt}${sourceFiles}`;
    const response = await fetch("/api/generate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ prompt: generationPrompt, filename: outputFilename, model: selectedModel, effort: codeEffort }) });
    const data = await response.json(); if (!response.ok) throw new Error(data.error || "File generation failed.");
    if (data.model === "Nexus Code" && data.codeTokensUsed) recordCodeUsage(data.codeTokensUsed);
    if (data.clarification) { addMessage(data.clarification, "assistant"); history.push({ role: "user", content: prompt }, { role: "assistant", content: data.clarification }); saveCurrentChat(); return; }
    const generatedLabel = data.model === "Nexus Code" ? `Nexus Code · ${data.effort} effort · ${data.codeEngine}. Review before running.` : "Generated file with Nexus’s local model. Review it carefully before using it.";
    addMessage(generatedLabel, "assistant", { name: data.filename, content: data.content }, generationPrompt);
    history.push({ role: "user", content: prompt }, { role: "assistant", content: `Prepared ${data.filename}` }); saveCurrentChat();
    input.value = "";
  } catch (error) { addMessage(error.message, "assistant"); }
  finally { setNeuralProcessing(false); typingRow.remove(); setBusy(false); input.focus(); }
}

function startNewChat() {
  saveCurrentChat(); activeChatId = makeId(); history = []; chess = null; attachedFiles = [];
  messages.replaceChildren(); welcome.hidden = false; input.value = ""; refreshAttachments(); resetTrainingPanel(); renderChatList(); input.focus();
}

function openModal(id) { document.querySelector(`#${id}`).hidden = false; }
function closeModal(id) { document.querySelector(`#${id}`).hidden = true; }
document.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", () => closeModal(button.dataset.close)));
document.querySelectorAll(".modal-backdrop").forEach((modal) => modal.addEventListener("click", (event) => { if (event.target === modal) modal.hidden = true; }));

function updateAccountSettings() {
  const root = document.querySelector("#account-settings"); root.replaceChildren();
  if (!userProfile) { const note = document.createElement("p"); note.className = "modal-note"; note.textContent = "Not signed in. Chats will not be saved."; root.append(note); return; }
  const details = document.createElement("div"); details.className = "account-details"; details.textContent = `${userProfile.name}\n${userProfile.email}`;
  const signout = document.createElement("button"); signout.className = "upload-button"; signout.textContent = "Sign out";
  signout.addEventListener("click", () => { saveCurrentChat(); userProfile = null; history = []; activeChatId = makeId(); messages.replaceChildren(); welcome.hidden = false; setSignedIn(null); closeModal("settings-modal"); });
  details.append(signout); root.append(details);
}

function saveSettings() {
  personality = document.querySelector("#personality").value.trim();
  const selectedTheme = document.querySelector("#theme-select").value;
  try {
    if (userProfile) localStorage.setItem(`nexus-personality-${userProfile.sub}`, personality);
    else window.sessionPersonality = personality;
    localStorage.setItem(memoryStorageKey(), document.querySelector("#memory-text").value.trim());
    localStorage.setItem(`${memoryStorageKey()}-enabled`, String(document.querySelector("#memory-enabled").checked));
    localStorage.setItem(themeStorageKey, selectedTheme);
  } catch (error) {
    addMessage(`Settings could not be saved in this browser: ${error.message}`, "assistant");
    return;
  }
  applyTheme(selectedTheme);
  closeModal("settings-modal");
}

function makeIllustration(prompt, { label: showLabel = true } = {}) {
  const label = escapeXml(String(prompt).slice(0, 90));
  let seed = [...String(prompt).toLowerCase()].reduce((n, ch) => (Math.imul(n, 33) + ch.charCodeAt(0)) >>> 0, 5381);
  const rand = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296);
  const night = /night|moon|star|space|galaxy/i.test(prompt), water = /ocean|sea|beach|water|lake/i.test(prompt), city = /city|town|street|building/i.test(prompt);
  const subject = /cat|dog|fox|bear|bird|dragon|rabbit|capybara|animal/i.test(prompt) ? "animal" : /car|vehicle|train|boat|rocket/i.test(prompt) ? "vehicle" : /house|castle|cabin|tower/i.test(prompt) ? "building" : "abstract";
  const hue = Math.floor(rand() * 360), skyTop = night ? "#10152f" : `hsl(${(hue + 195) % 360} 66% 74%)`, skyBottom = night ? "#43386b" : `hsl(${(hue + 28) % 360} 80% 88%)`;
  const sun = night ? "#eee8cf" : `hsl(${Math.floor(rand()*35+35)} 95% 72%)`;
  const clouds = Array.from({length: 3 + Math.floor(rand()*4)}, () => { const x=Math.floor(rand()*560), y=Math.floor(rand()*145+25), s=Math.floor(rand()*20+12); return `<g fill="#fff" opacity=".${Math.floor(rand()*4+4)}"><ellipse cx="${x}" cy="${y}" rx="${s*1.7}" ry="${s*.55}"/><circle cx="${x-s*.5}" cy="${y-5}" r="${s*.6}"/><circle cx="${x+s*.3}" cy="${y-8}" r="${s*.8}"/></g>`; }).join("");
  const stars = night ? Array.from({length: 45},()=>`<circle cx="${Math.floor(rand()*560)}" cy="${Math.floor(rand()*240)}" r="${(rand()*2+0.5).toFixed(1)}" fill="#fff4d3" opacity="${(rand()*.7+.2).toFixed(2)}"/>`).join("") : clouds;
  const ridges = water
    ? `<path d="M0 260 Q140 220 280 268 T560 248 V480 H0Z" fill="#3187a1"/><path d="M0 320 Q160 280 300 326 T560 306" fill="none" stroke="#b8edf2" stroke-width="${Math.floor(rand()*6+3)}"/><path d="M0 370 Q170 330 340 375 T560 360 V480 H0Z" fill="#24677d"/>`
    : `<path d="M0 320 ${Array.from({length:7},(_,i)=>`L${i*95} ${Math.floor(rand()*145+130)}`).join(" ")} L560 340 V480 H0Z" fill="#${city?"55516f":"596c78"}"/><path d="M0 365 Q130 315 270 367 T560 350 V480 H0Z" fill="#${city?"33364a":"537b61"}"/>`;
  const objects = city ? Array.from({length:8},(_,i)=>{const x=i*72+Math.floor(rand()*12),h=Math.floor(rand()*115+55);return `<rect x="${x}" y="${350-h}" width="${48+Math.floor(rand()*18)}" height="${h}" fill="hsl(${Math.floor(rand()*360)} 22% 32%)"/>${Array.from({length:5},(_,j)=>`<rect x="${x+8+(j%2)*16}" y="${360-h+Math.floor(j/2)*23}" width="7" height="10" fill="#f6d88a" opacity=".85"/>`).join("")}`}).join("") : Array.from({length:5},()=>{const x=Math.floor(rand()*620-30), y=Math.floor(rand()*65+305), h=Math.floor(rand()*45+25);return `<path d="M${x} ${y}l-${h/3} ${h}h${h*2/3}l-${h/3}-${h}Z" fill="#31563e"/><rect x="${x-3}" y="${y+h*.45}" width="6" height="${h*.6}" fill="#71533d"/>`}).join("");
  let focal = "";
  if (subject === "animal") { const x=Math.floor(rand()*150+300),y=Math.floor(rand()*45+275),coat=`hsl(${Math.floor(rand()*35+18)} 38% ${Math.floor(rand()*18+34)}%)`; focal=`<g transform="translate(${x} ${y})"><ellipse cx="0" cy="25" rx="58" ry="35" fill="${coat}"/><circle cx="42" cy="-2" r="27" fill="${coat}"/><path d="M25 -22l-8 -22 21 14m18 8 14 -18 1 27" fill="${coat}"/><circle cx="51" cy="-5" r="3" fill="#171717"/><ellipse cx="66" cy="8" rx="10" ry="7" fill="#30231e"/><path d="M-32 48v20m45-20v20" stroke="#382d28" stroke-width="8" stroke-linecap="round"/></g>`; }
  if (subject === "vehicle") { const color=`hsl(${Math.floor(rand()*360)} 68% 52%)`; focal=`<g transform="translate(${Math.floor(rand()*80+45)} 300)"><ellipse cx="190" cy="95" rx="175" ry="15" fill="#111" opacity=".25"/><path d="M20 65l32-38h77l38-28h78l51 38 62 18 17 40H8Z" fill="${color}" stroke="#343849" stroke-width="5"/><path d="M143 8h93l42 34H101Z" fill="#bfe7f0"/><circle cx="85" cy="91" r="25" fill="#20232a"/><circle cx="290" cy="91" r="25" fill="#20232a"/></g>`; }
  if (subject === "building") { focal=`<g transform="translate(${Math.floor(rand()*90+140)} ${Math.floor(rand()*20+190)})"><rect x="40" y="90" width="190" height="150" fill="#${Math.floor(rand()*2)?"d69c70":"c77c68"}"/><path d="M20 95l115-90 115 90Z" fill="#65485b"/><rect x="111" y="160" width="48" height="80" fill="#493f50"/>${Array.from({length:4},(_,i)=>`<rect x="${57+i*42}" y="120" width="22" height="28" fill="#f7df9a"/>`).join("")}</g>`; }
  if (subject === "abstract") focal=Array.from({length:7},()=>{const x=Math.floor(rand()*500+30),y=Math.floor(rand()*310+80),r=Math.floor(rand()*55+15),c=`hsl(${Math.floor(rand()*360)} 72% 58%)`;return rand()>.5?`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" opacity=".78"/>`:`<path d="M${x} ${y-r}l${r} ${r*2}h-${r*2}Z" fill="${c}" opacity=".78"/>`}).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 560 480" role="img" aria-label="${label}"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="${skyTop}"/><stop offset="1" stop-color="${skyBottom}"/></linearGradient></defs><rect width="560" height="480" rx="24" fill="url(#sky)"/><circle cx="${Math.floor(rand()*300+180)}" cy="${Math.floor(rand()*100+55)}" r="${Math.floor(rand()*25+28)}" fill="${sun}"/>${stars}${ridges}${objects}${focal}${showLabel ? `<rect y="446" width="560" height="34" fill="#171a28" opacity=".82"/><text x="22" y="469" fill="white" font-family="system-ui,sans-serif" font-size="13">${label}</text>` : ""}</svg>`;
}
function makeSongWav(prompt) {
  const sampleRate = 22050, bpm = /slow|calm|relax/i.test(prompt) ? 76 : /fast|upbeat|dance/i.test(prompt) ? 132 : 104;
  const beatSeconds = 60 / bpm, beats = 32, count = Math.floor(sampleRate * beatSeconds * beats), dataBytes = count * 2;
  const buffer = new ArrayBuffer(44 + dataBytes), view = new DataView(buffer), bytes = new Uint8Array(buffer);
  const write = (offset, value) => { for (let i = 0; i < value.length; i++) bytes[offset + i] = value.charCodeAt(i); };
  write(0, "RIFF"); view.setUint32(4, 36 + dataBytes, true); write(8, "WAVEfmt "); view.setUint32(16, 16, true); view.setUint16(20, 1, true); view.setUint16(22, 1, true); view.setUint32(24, sampleRate, true); view.setUint32(28, sampleRate * 2, true); view.setUint16(32, 2, true); view.setUint16(34, 16, true); write(36, "data"); view.setUint32(40, dataBytes, true);
  let seed = [...prompt].reduce((sum, char) => (sum * 31 + char.charCodeAt(0)) >>> 0, 7);
  const random = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const minor = /sad|dark|minor|melancholy/i.test(prompt), scale = minor ? [0,2,3,5,7,8,10] : [0,2,4,5,7,9,11], rootMidi = 48 + Math.floor(random() * 5);
  const melodyNotes = Array.from({ length: beats }, (_, beat) => rootMidi + scale[Math.floor(random() * scale.length)] + (Math.floor(beat / 8) % 2 ? 12 : 0));
  const hz = (midi) => 440 * Math.pow(2, (midi - 69) / 12), sampleView = new DataView(buffer);
  for (let n = 0; n < count; n++) {
    const time = n / sampleRate, beat = time / beatSeconds, beatIndex = Math.floor(beat), within = beat - beatIndex;
    const melodyHz = hz(melodyNotes[Math.min(beats - 1, beatIndex)]), bassHz = hz(rootMidi - 12 + [0, 7, 5, 7][Math.floor(beatIndex / 4) % 4]);
    const envelope = Math.min(1, within * 18) * Math.min(1, (1 - within) * 12);
    const melody = (Math.sin(2 * Math.PI * melodyHz * time) + 0.24 * Math.sin(2 * Math.PI * melodyHz * 2 * time)) * envelope * 0.25;
    const bass = Math.sin(2 * Math.PI * bassHz * time) * 0.11;
    sampleView.setInt16(44 + n * 2, Math.max(-1, Math.min(1, melody + bass)) * 32767, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
async function promptWithAssetLinks(kind, prompt) {
  try {
    const response = await fetch(`/api/modality/matches?kind=${encodeURIComponent(kind)}&prompt=${encodeURIComponent(prompt)}`);
    const data = await response.json();
    const labels = (data.matches || []).map((item) => item.label).filter(Boolean);
    return { prompt: labels.length ? `${prompt}; learned ${kind} references: ${labels.join("; ")}` : prompt, labels };
  } catch { return { prompt, labels: [] }; }
}
async function imageGeometryFromFile(file) {
  if (!file.type.startsWith("image/")) return null;
  let bitmap;
  try { bitmap = await createImageBitmap(file); } catch { return null; }
  const canvas = document.createElement("canvas"); canvas.width = 16; canvas.height = 16;
  drawCover(canvas, bitmap, bitmap.width, bitmap.height); bitmap.close?.();
  const pixels = canvas.getContext("2d", { willReadFrequently: true }).getImageData(0, 0, 16, 16).data, colors = [];
  for (let i = 0; i < pixels.length; i += 4) colors.push(`#${[0,1,2].map((k) => Math.round(pixels[i+k]/32)*32).map((v) => Math.min(255,v).toString(16).padStart(2,"0")).join("")}`);
  return colors;
}
/* ---- Image resolution tiers, canvas rendering and the Interactive viewer ---- */
const IMAGE_TIERS = { VL: 16, L: 32, M: 64, H: 128, VH: 256, VHH: 612, MX: 1224, UR: 2448, SHR: 4896 };
/* Plan gates. Edit these tables to change who can use what ("Free" = everyone). */
const PLAN_ORDER = ["Free", "Pro", "Max", "Ultra"];
const IMAGE_TIER_PLAN = { VL: "Free", L: "Free", M: "Free", H: "Free", VH: "Free", VHH: "Free", MX: "Pro", UR: "Ultra", SHR: "Ultra" };
const FEATURE_PLAN = { song: "Pro", minis: "Pro", code: "Pro" };
const MIN_IMAGE_MS = 5000;
function planAllows(needed, plan = activePlan()) { return PLAN_ORDER.indexOf(plan) >= PLAN_ORDER.indexOf(needed); }
function planChip(needed) { return needed === "Free" ? "Free" : needed === "Pro" ? "Pro+" : needed; }
function lockedText(what, needed) { return `${what} needs ${needed === "Pro" ? "a Pro, Max or Ultra plan" : `the ${needed} plan`}. Open Settings → Upgrade Plan to switch (free for testing).`; }
function modelPlanNeed(model) { return model === "Nexus Minis" ? FEATURE_PLAN.minis : model === "Nexus Code" ? FEATURE_PLAN.code : null; }
let planToastTimer;
function planToast(text) {
  let toast = document.querySelector("#plan-toast");
  if (!toast) { toast = document.createElement("div"); toast.id = "plan-toast"; toast.className = "plan-toast"; toast.setAttribute("role", "status"); document.body.append(toast); }
  toast.textContent = text; toast.classList.add("show");
  clearTimeout(planToastTimer); planToastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
}
function blockedInChat(text) { welcome.hidden = true; addMessage(text, "assistant"); }
function resolveImageTier(tierKey) {
  const selected = document.querySelector("#image-output-size")?.value;
  return tierKey && IMAGE_TIERS[tierKey] ? tierKey : IMAGE_TIERS[selected] ? selected : DEFAULT_IMAGE_TIER;
}
const DEFAULT_IMAGE_TIER = "H";

function parseImageRequest(rawPrompt) {
  let prompt = String(rawPrompt || "").trim();
  const trailing = /[\s,;:]*[(\[]?\binteractive\b[)\]]?[\s.!]*$/i;
  const interactive = trailing.test(prompt);
  if (interactive) prompt = prompt.replace(trailing, "").trim();
  return { prompt, interactive };
}
function loadImage(url) {
  return new Promise((resolve, reject) => { const img = new Image(); img.onload = () => resolve(img); img.onerror = () => reject(new Error("The image could not be loaded.")); img.src = url; });
}
/* Centre-crops the source to a square and scales it to the canvas. Large downscales are done in halving steps so tiny sizes stay smooth, not aliased. */
function drawCover(target, source, sw, sh) {
  const size = target.width, crop = Math.min(sw, sh);
  let current = source, ox = (sw - crop) / 2, oy = (sh - crop) / 2, cw = crop;
  while (cw / 2 >= size) {
    const half = Math.floor(cw / 2), step = document.createElement("canvas"); step.width = step.height = half;
    const stepCtx = step.getContext("2d"); stepCtx.imageSmoothingQuality = "high"; stepCtx.drawImage(current, ox, oy, cw, cw, 0, 0, half, half);
    current = step; ox = oy = 0; cw = half;
  }
  const ctx = target.getContext("2d"); ctx.imageSmoothingQuality = "high"; ctx.drawImage(current, ox, oy, cw, cw, 0, 0, size, size);
}
async function trainedImageSketch(prompt) {
  try { const response = await fetch(`/api/modality/sketch?prompt=${encodeURIComponent(prompt)}`); const data = await response.json(); return data.geometry ? data : null; }
  catch { return null; }
}
async function drawLearnedReference(canvas, learned) {
  try {
    const img = await loadImage(`/api/modality/asset?id=${encodeURIComponent(learned.id)}`);
    drawCover(canvas, img, img.naturalWidth || 512, img.naturalHeight || 512);
    return "saved reference file";
  } catch {}
  const grid = document.createElement("canvas"); grid.width = grid.height = 16;
  const gridCtx = grid.getContext("2d");
  learned.geometry.forEach((color, index) => { gridCtx.fillStyle = color; gridCtx.fillRect(index % 16, Math.floor(index / 16), 1, 1); });
  const ctx = canvas.getContext("2d"); ctx.imageSmoothingEnabled = false; ctx.drawImage(grid, 0, 0, canvas.width, canvas.height);
  return "16×16 color sketch (the original file was unavailable)";
}
async function drawProceduralScene(canvas, prompt) {
  const svg = makeIllustration(prompt, { label: false }).replace("<svg ", '<svg width="560" height="480" ');
  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  try { drawCover(canvas, await loadImage(url), 560, 480); } finally { URL.revokeObjectURL(url); }
}
function seededRandom(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
async function loadReferenceCanvas(learned, S) {
  const src = document.createElement("canvas"); src.width = src.height = S;
  const ctx = src.getContext("2d");
  if (learned.source) { drawCover(src, learned.source, learned.source.width, learned.source.height); return src; }
  try { const img = await loadImage(`/api/modality/asset?id=${encodeURIComponent(learned.id)}`); drawCover(src, img, img.naturalWidth || 512, img.naturalHeight || 512); }
  catch {
    const grid = document.createElement("canvas"); grid.width = grid.height = 16; const g = grid.getContext("2d");
    learned.geometry.forEach((color, index) => { g.fillStyle = color; g.fillRect(index % 16, Math.floor(index / 16), 1, 1); });
    ctx.imageSmoothingEnabled = false; ctx.drawImage(grid, 0, 0, S, S);
  }
  return src;
}
/* Draws the reference at the exact output size, so every pixel keeps its own true colour with no added noise. */
async function paintFromReference(canvas, learned) {
  const size = canvas.width, ref = await loadReferenceCanvas(learned, Math.max(256, size));
  drawCover(canvas, ref, ref.width, ref.height);
}
/* "capybara with orange on its head" -> ["capybara", "orange"]: the first thing named is the main subject, the rest are painted onto it. */
function splitPromptSubjects(prompt) {
  const filler = /\b(?:a|an|the|its|his|her|their|my|your|of|some|head|top|side|back|left|right|front|above|below|up|down)\b/gi;
  const parts = String(prompt).split(/\b(?:with|on|wearing|holding|beside|next to|near|behind|in front of|under|over|above|below|and|in|at)\b/i)
    .map((part) => part.replace(filler, " ").replace(/[^\p{L}\p{N}\s'-]/gu, " ").replace(/\s+/g, " ").trim().toLowerCase()).filter(Boolean);
  const unique = [...new Set(parts)].slice(0, 3);
  return unique.length > 1 ? unique : [];
}
function placementFor(prompt) {
  const text = String(prompt).toLowerCase();
  if (/\b(?:head|top|hat|wearing|above|over)\b/.test(text)) return [0.5, 0.2];
  if (/\bleft\b/.test(text)) return [0.22, 0.58];
  if (/\b(?:under|below|front|feet)\b/.test(text)) return [0.5, 0.8];
  return [0.78, 0.58];
}
/* Flood fill from the edges: colours inside the object are never removed, even if they resemble the background. */
function backgroundMask(d, side, tolerance = 42) {
  const samples = [], mask = new Uint8Array(side * side), stack = [];
  const edge = (k) => [k, (side - 1) * side + k, k * side, k * side + side - 1];
  for (let k = 0; k < side; k += Math.max(1, Math.floor(side / 24))) for (const p of edge(k)) samples.push([d[p * 4], d[p * 4 + 1], d[p * 4 + 2]]);
  const visit = (p) => {
    if (mask[p]) return;
    const r = d[p * 4], g = d[p * 4 + 1], b = d[p * 4 + 2];
    if (samples.some((c) => (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2 < tolerance * tolerance)) { mask[p] = 1; stack.push(p); }
  };
  for (let k = 0; k < side; k++) for (const p of edge(k)) visit(p);
  while (stack.length) {
    const p = stack.pop(), x = p % side;
    if (x > 0) visit(p - 1);
    if (x < side - 1) visit(p + 1);
    if (p >= side) visit(p - side);
    if (p < side * (side - 1)) visit(p + side);
  }
  return mask;
}
/* Paints the reference for one extra word as its own pixels, cuts out its background, and places it on the main picture. */
async function paintElement(canvas, learned, spot, slot, count) {
  const size = canvas.width, side = Math.max(8, Math.round(size * 0.3)), sprite = document.createElement("canvas");
  sprite.width = sprite.height = side;
  await paintFromReference(sprite, learned);
  const sctx = sprite.getContext("2d", { willReadFrequently: true }), img = sctx.getImageData(0, 0, side, side), d = img.data;
  const smooth = (lo, hi, v) => { const t = Math.min(1, Math.max(0, (v - lo) / (hi - lo))); return t * t * (3 - 2 * t); };
  const outside = backgroundMask(d, side);
  const alpha = new Float32Array(side * side), feather = new Float32Array(side * side); let covered = 0;
  for (let y = 0; y < side; y++) for (let x = 0; x < side; x++) {
    const p = y * side + x, r = Math.hypot((x + 0.5) / side * 2 - 1, (y + 0.5) / side * 2 - 1);
    feather[p] = smooth(0, 1, (0.98 - r) / 0.3);
    alpha[p] = outside[p] ? 0 : smooth(0, 1, (1.1 - r) / 0.15); covered += alpha[p];
  }
  const useKey = covered / (side * side) > 0.08;
  for (let p = 0; p < side * side; p++) d[p * 4 + 3] = Math.round(255 * (useKey ? alpha[p] : feather[p]));
  sctx.putImageData(img, 0, 0);
  const shift = (slot - (count - 1) / 2) * side * 1.05;
  const cx = Math.min(size - side / 2, Math.max(side / 2, spot[0] * size + shift)), cy = Math.min(size - side / 2, Math.max(side / 2, spot[1] * size));
  canvas.getContext("2d").drawImage(sprite, Math.round(cx - side / 2), Math.round(cy - side / 2));
}
async function renderImageCanvas(prompt, size) {
  const matched = await promptWithAssetLinks("image", prompt);
  const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
  const subjects = splitPromptSubjects(prompt);
  if (subjects.length) {
    const main = await trainedImageSketch(subjects[0]);
    if (main) await paintFromReference(canvas, main);
    else await drawProceduralScene(canvas, matched.prompt);
    return { canvas, learned: Boolean(main), caption: main?.caption, labels: matched.labels, missing: [] };
  }
  const learned = await trainedImageSketch(prompt);
  if (learned) return { canvas, learned: true, caption: learned.caption, how: await paintFromReference(canvas, learned) ?? "pixels", labels: matched.labels, missing: [] };
  await drawProceduralScene(canvas, matched.prompt);
  return { canvas, learned: false, labels: matched.labels, missing: [] };
}
/* Magic-wand region: every pixel connected to (x, y) whose colour is within `tolerance` of the clicked pixel. */
function selectRegion(data, width, height, x, y, tolerance) {
  const total = width * height, mask = new Uint8Array(total), stack = new Int32Array(total), start = y * width + x;
  const r = data[start * 4], g = data[start * 4 + 1], b = data[start * 4 + 2], limit = tolerance * tolerance;
  const near = (p) => { const i = p * 4, dr = data[i] - r, dg = data[i + 1] - g, db = data[i + 2] - b; return dr * dr + dg * dg + db * db <= limit; };
  let top = 0, count = 0; stack[top++] = start; mask[start] = 1;
  while (top) {
    const p = stack[--top], px = p % width; count++;
    if (px > 0 && !mask[p - 1] && near(p - 1)) { mask[p - 1] = 1; stack[top++] = p - 1; }
    if (px < width - 1 && !mask[p + 1] && near(p + 1)) { mask[p + 1] = 1; stack[top++] = p + 1; }
    if (p >= width && !mask[p - width] && near(p - width)) { mask[p - width] = 1; stack[top++] = p - width; }
    if (p + width < total && !mask[p + width] && near(p + width)) { mask[p + width] = 1; stack[top++] = p + width; }
  }
  return { mask, count };
}
function mountPixelImage(host, canvas, { alt, interactive, filename }) {
  const size = canvas.width, wrap = document.createElement("div");
  wrap.className = `pixel-image${interactive ? " is-interactive" : ""}`;
  wrap.style.setProperty("--display-size", `${size < 128 ? 320 : 480}px`);
  let view = canvas;
  if (interactive) { view = document.createElement("canvas"); view.width = view.height = size; view.getContext("2d").drawImage(canvas, 0, 0); }
  if (size > 480) view.style.imageRendering = "auto";
  view.setAttribute("role", "img"); view.setAttribute("aria-label", alt);
  wrap.append(view); host.append(wrap);
  const tools = document.createElement("div"); tools.className = "pixel-tools";
  const download = document.createElement("a"); download.className = "download-file"; download.textContent = `Download PNG (${size}×${size})`; download.download = filename; download.hidden = true;
  canvas.toBlob((blob) => { if (blob) { download.href = URL.createObjectURL(blob); download.hidden = false; } }, "image/png");
  tools.append(download); host.append(tools);
  if (!interactive) return;
  const base = canvas.getContext("2d").getImageData(0, 0, size, size);
  const readout = document.createElement("p"); readout.className = "pixel-readout"; readout.setAttribute("aria-live", "polite");
  const cursor = document.createElement("div"); cursor.className = "pixel-cursor"; wrap.append(cursor);
  const clearButton = document.createElement("button"); clearButton.type = "button"; clearButton.className = "upload-button"; clearButton.textContent = "Clear selection"; clearButton.hidden = true;
  tools.append(clearButton); host.append(readout);
  view.tabIndex = 0;
  const hex = (x, y) => { const i = (y * size + x) * 4; return `#${[0, 1, 2].map((k) => base.data[i + k].toString(16).padStart(2, "0")).join("")}`; };
  let cx = Math.floor(size / 2), cy = Math.floor(size / 2), selection = null;
  const intro = "Click or tap to select a region of similar color. Keyboard: arrow keys move, Enter selects, Esc clears.";
  readout.textContent = intro;
  function paint() {
    const ctx = view.getContext("2d");
    if (!selection) { ctx.putImageData(base, 0, 0); return; }
    const out = new ImageData(new Uint8ClampedArray(base.data), size, size), data = out.data, mask = selection.mask;
    for (let p = 0; p < mask.length; p++) if (!mask[p]) { const i = p * 4; data[i] *= 0.3; data[i + 1] *= 0.3; data[i + 2] *= 0.3; }
    ctx.putImageData(out, 0, 0);
  }
  function clearSelection() { selection = null; paint(); clearButton.hidden = true; readout.textContent = intro; }
  function moveCursor(x, y) {
    cx = Math.min(size - 1, Math.max(0, x)); cy = Math.min(size - 1, Math.max(0, y));
    Object.assign(cursor.style, { display: "block", left: `${cx / size * 100}%`, top: `${cy / size * 100}%`, width: `${100 / size}%`, height: `${100 / size}%` });
    if (!selection) readout.textContent = `Pixel (${cx}, ${cy}) · ${hex(cx, cy)}`;
  }
  function selectHere() {
    if (selection && selection.mask[cy * size + cx]) { clearSelection(); moveCursor(cx, cy); return; }
    selection = selectRegion(base.data, size, size, cx, cy, size <= 32 ? 60 : 44); paint(); clearButton.hidden = false;
    readout.textContent = `Selected region: ${selection.count.toLocaleString()} pixels (${(100 * selection.count / (size * size)).toFixed(1)}% of the image) · clicked color ${hex(cx, cy)}. Click it again to deselect.`;
  }
  const pointer = (event) => { const rect = view.getBoundingClientRect(); moveCursor(Math.floor((event.clientX - rect.left) * size / rect.width), Math.floor((event.clientY - rect.top) * size / rect.height)); };
  view.addEventListener("pointermove", pointer);
  view.addEventListener("pointerleave", () => { if (document.activeElement !== view) cursor.style.display = "none"; });
  view.addEventListener("click", (event) => { pointer(event); selectHere(); });
  view.addEventListener("focus", () => moveCursor(cx, cy));
  view.addEventListener("blur", () => { cursor.style.display = "none"; });
  view.addEventListener("keydown", (event) => {
    const step = event.shiftKey ? Math.max(1, Math.round(size / 16)) : 1;
    const moves = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
    if (moves[event.key]) { event.preventDefault(); moveCursor(cx + moves[event.key][0], cy + moves[event.key][1]); }
    else if (event.key === "Enter" || event.key === " ") { event.preventDefault(); selectHere(); }
    else if (event.key === "Escape") clearSelection();
  });
  clearButton.addEventListener("click", clearSelection);
}
async function createSongInChat(prompt) {
  const clean = String(prompt || "").trim();
  if (!clean) { addMessage("Add a song description after /Song:.", "assistant"); return; }
  const userText = `/Song: ${clean}`, matched = await promptWithAssetLinks("sound", clean), blob = makeSongWav(matched.prompt), url = URL.createObjectURL(blob);
  welcome.hidden = true; addMessage(userText, "user");
  const row = addMessage(`Generated a short procedural instrumental WAV${matched.labels.length ? ` guided by Sound Neural Bridge labels: ${matched.labels.join("; ")}` : ""}. Nexus has not trained a music-generation model.`, "assistant");
  const audio = document.createElement("audio"); audio.controls = true; audio.src = url; audio.className = "generated-audio-preview";
  const download = document.createElement("a"); download.className = "download-file"; download.href = url; download.download = "nexus-song.wav"; download.textContent = "Download song WAV";
  row.append(audio, download); history.push({ role: "user", content: userText }, { role: "assistant", content: "Generated a procedural instrumental song." }); saveCurrentChat();
}
let imageGenerating = false;
const waitMs = (ms) => new Promise((resolve) => window.setTimeout(resolve, ms));
function makeImageLoader() {
  const box = document.createElement("div"); box.className = "image-loader"; box.setAttribute("role", "status"); box.setAttribute("aria-label", "Generating image");
  box.innerHTML = '<div class="il-scene" aria-hidden="true"><span class="il-floor"></span><span class="il-easel-leg il-el1"></span><span class="il-easel-leg il-el2"></span><div class="il-canvas"><i class="il-stroke il-s1"></i><i class="il-stroke il-s2"></i><i class="il-stroke il-s3"></i><i class="il-stroke il-s4"></i></div><span class="il-stool"><i class="il-seat"></i><i class="il-sleg il-sl1"></i><i class="il-sleg il-sl2"></i></span><span class="il-leg"></span><span class="mini-bot il-bot"><b></b><b></b><em></em><span class="il-arm2"></span><span class="il-arm"><i class="il-brush"></i></span></span><span class="il-palette"><i></i><i></i><i></i><i></i></span></div><div class="il-text">Generating image<span class="typing-dots" aria-hidden="true"><i></i><i></i><i></i></span></div>';
  return box;
}
/* Shows the painting Nexus Mini while `work` runs, and keeps it up for at least MIN_IMAGE_MS. */
async function withImageLoader(host, work) {
  const loader = makeImageLoader(); host.append(loader);
  const started = performance.now();
  try {
    const made = await work();
    const left = MIN_IMAGE_MS - (performance.now() - started);
    if (left > 0) await waitMs(left);
    return made;
  } finally { loader.remove(); }
}
async function createImage() {
  if (!userProfile || imageGenerating) return;
  const request = parseImageRequest(document.querySelector("#image-prompt").value); if (!request.prompt) return;
  const tier = resolveImageTier(null), size = IMAGE_TIERS[tier], needed = IMAGE_TIER_PLAN[tier];
  const interactive = request.interactive || document.querySelector("#image-interactive").checked;
  const result = document.querySelector("#image-result"); result.replaceChildren();
  if (!planAllows(needed)) { result.textContent = lockedText(`/Image${tier} (${size}×${size})`, needed); return; }
  const button = document.querySelector("#make-image"); imageGenerating = true; button.disabled = true;
  try {
    const made = await withImageLoader(result, () => renderImageCanvas(request.prompt, size));
    mountPixelImage(result, made.canvas, { alt: request.prompt, interactive, filename: `nexus-image-${size}x${size}.png` });
  } catch (error) { result.textContent = `Could not make that image: ${error.message}`; }
  finally { imageGenerating = false; button.disabled = false; }
}
async function createImageInChat(rawPrompt, tierKey = null) {
  if (!userProfile) { addMessage("Sign in to use the local image tool.", "assistant"); return; }
  const { prompt, interactive } = parseImageRequest(rawPrompt);
  if (!prompt) { addMessage("Add a scene description after /Image:, for example /ImageM: a red fox Interactive.", "assistant"); return; }
  const tier = resolveImageTier(tierKey), size = IMAGE_TIERS[tier];
  if (!planAllows(IMAGE_TIER_PLAN[tier])) { addMessage(lockedText(`/Image${tier} (${size}×${size})`, IMAGE_TIER_PLAN[tier]), "assistant"); return; }
  const command = `/Image${tierKey || ""}: ${prompt}${interactive ? " Interactive" : ""}`;
  welcome.hidden = true;
  addMessage(command, "user");
  imageGenerating = true; setBusy(true);
  const loaderRow = document.createElement("article"); loaderRow.className = "message assistant";
  const loaderLabel = document.createElement("div"); loaderLabel.className = "message-label"; loaderLabel.textContent = "NEXUS";
  loaderRow.append(loaderLabel); messages.append(loaderRow); loaderRow.scrollIntoView({ behavior: "smooth", block: "end" });
  let made;
  try { made = await withImageLoader(loaderRow, () => renderImageCanvas(prompt, size)); }
  catch (error) { loaderRow.remove(); addMessage(`Could not make that image: ${error.message}`, "assistant"); imageGenerating = false; setBusy(false); return; }
  loaderRow.remove(); imageGenerating = false; setBusy(false);
  const dims = `${size}×${size}`;
  const subject = prompt.replace(/^\s*(?:a|an|the)\s+/i, "").replace(/[.!?\s]+$/, "");
  const text = `Generated ${/^[aeiou]/i.test(subject) ? "an" : "a"} ${subject}.`
    + (made.missing?.length ? ` There is no trained reference for ${made.missing.map((word) => `“${word}”`).join(" or ")} yet, so ${made.missing.length > 1 ? "they were" : "it was"} left out.` : "")
    + (interactive ? " Click or tap the image to select a region." : "");
  const row = addMessage(text, "assistant", null, command);
  const preview = document.createElement("div"); preview.className = "generated-image-preview";
  mountPixelImage(preview, made.canvas, { alt: prompt, interactive, filename: `nexus-image-${dims.replace("×", "x")}.png` }); row.append(preview);
  history.push({ role: "user", content: command }, { role: "assistant", content: `Created a ${dims} image.` });
  saveCurrentChat();
}
/* ---- "/Image" type picker above the composer ---- */
const imageMenu = document.querySelector("#image-menu");
let imageMenuKeys = [], imageMenuActive = -1;
function closeImageMenu() { imageMenu.hidden = true; imageMenuKeys = []; imageMenuActive = -1; }
function paintImageMenuActive() { imageMenu.querySelectorAll(".im-item").forEach((item, index) => { item.classList.toggle("active", index === imageMenuActive); if (index === imageMenuActive) item.scrollIntoView({ block: "nearest" }); }); }
function pickImageTier(key) {
  const needed = IMAGE_TIER_PLAN[key];
  if (!planAllows(needed)) { planToast(lockedText(`/Image${key} (${IMAGE_TIERS[key]}×${IMAGE_TIERS[key]})`, needed)); return; }
  input.value = `/Image${key}: `; closeImageMenu(); input.focus(); input.setSelectionRange(input.value.length, input.value.length); input.dispatchEvent(new Event("input"));
}
function renderImageMenu() {
  const match = input.value.match(/^\/image([a-z]*)$/i);
  const keys = match ? Object.keys(IMAGE_TIERS).filter((key) => key.startsWith(match[1].toUpperCase())) : [];
  if (!keys.length) { closeImageMenu(); return; }
  imageMenuKeys = keys; imageMenuActive = -1; imageMenu.replaceChildren();
  const head = document.createElement("div"); head.className = "im-head";
  head.innerHTML = "<span>Image types</span><span>Pro+ = Pro, Max or Ultra</span>"; imageMenu.append(head);
  for (const key of keys) {
    const size = IMAGE_TIERS[key], needed = IMAGE_TIER_PLAN[key], locked = !planAllows(needed);
    const item = document.createElement("button"); item.type = "button"; item.className = `im-item${locked ? " locked" : ""}`; item.setAttribute("role", "option");
    item.title = `${(size * size).toLocaleString()} pixels in total`;
    const cmd = document.createElement("span"); cmd.className = "im-cmd"; cmd.textContent = `/Image${key}`;
    const px = document.createElement("span"); px.className = "im-px"; px.textContent = `${size.toLocaleString()} × ${size.toLocaleString()} px`;
    const plan = document.createElement("span"); plan.className = "im-plan"; plan.textContent = `${locked ? "🔒 " : ""}${planChip(needed)}`;
    item.append(cmd, px, plan);
    item.addEventListener("mousedown", (event) => event.preventDefault());
    item.addEventListener("click", () => pickImageTier(key));
    imageMenu.append(item);
  }
  imageMenu.hidden = false;
}
input.addEventListener("input", renderImageMenu);
form.addEventListener("submit", () => window.setTimeout(renderImageMenu, 0));
document.addEventListener("click", (event) => { if (!imageMenu.hidden && !form.contains(event.target)) closeImageMenu(); });
/* Legal chess rules run through chess.js; Nexus searches a small move tree. */
const chessGlyph = { K: "♔", Q: "♕", R: "♖", B: "♗", N: "♘", P: "♙", k: "♚", q: "♛", r: "♜", b: "♝", n: "♞", p: "♟" };
function chessSound(kind = "move") {
  try {
    const Audio = window.AudioContext || window.webkitAudioContext; if (!Audio) return;
    const ctx = new Audio(), osc = ctx.createOscillator(), gain = ctx.createGain(), filter = ctx.createBiquadFilter();
    const capture = kind === "capture", end = kind === "win" || kind === "draw";
    osc.type = "triangle"; osc.frequency.setValueAtTime(capture ? 185 : end ? 260 : 320, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(capture ? 95 : 150, ctx.currentTime + .055);
    filter.type = "lowpass"; filter.frequency.value = 900; gain.gain.setValueAtTime(.0001, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(capture ? .12 : .075, ctx.currentTime + .006); gain.gain.exponentialRampToValueAtTime(.0001, ctx.currentTime + .085);
    osc.connect(filter); filter.connect(gain); gain.connect(ctx.destination); osc.start(); osc.stop(ctx.currentTime + .09);
    if (end) setTimeout(() => { try { const o=ctx.createOscillator(), g=ctx.createGain(); o.type="triangle";o.frequency.value=kind==="win"?520:210;g.gain.setValueAtTime(.05,ctx.currentTime);g.gain.exponentialRampToValueAtTime(.0001,ctx.currentTime+.18);o.connect(g);g.connect(ctx.destination);o.start();o.stop(ctx.currentTime+.19);o.onended=()=>ctx.close(); } catch { ctx.close(); } }, 100);
    else osc.onended = () => ctx.close();
  } catch {}
}
function chessSquareAt(r, c) { return `${String.fromCharCode(97+c)}${8-r}`; }
function drawChess() {
  if (!chess?.boardNode || !chess.state) return;
  const board = document.createElement("div"); board.className = "chess-board"; board.setAttribute("role", "grid");
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    const at = chessSquareAt(r,c), piece = chess.state.board[r][c];
    const square = document.createElement("button"); square.type = "button"; square.className = `chess-square ${(r+c)%2?"dark":"light"}`;
    const glyph = document.createElement("span"); glyph.className = "chess-piece"; glyph.textContent = chessGlyph[piece] || ""; square.replaceChildren(glyph); square.disabled = chess.state.over || chess.waiting;
    square.dataset.square = at;
    square.draggable = piece !== "." && piece === piece.toUpperCase() && !chess.state.over && !chess.waiting;
    square.addEventListener("dragstart", (event) => {
      if (!square.draggable) { event.preventDefault(); return; }
      chess.selected = at; chess.legalTargets = chess.state.legalMoves.filter(move => move.from === at).map(move => move.to);
      event.dataTransfer.setData("text/plain", at); event.dataTransfer.effectAllowed = "move";
      for (const target of board.querySelectorAll(".chess-square")) if (chess.legalTargets.includes(target.dataset.square)) target.classList.add("move-target");
    });
    square.addEventListener("dragover", (event) => { if (chess.legalTargets.includes(at)) { event.preventDefault(); event.dataTransfer.dropEffect = "move"; } });
    square.addEventListener("drop", (event) => { event.preventDefault(); const from = event.dataTransfer.getData("text/plain"); if (from && chess.legalTargets.includes(at)) void sendChessMove(from, at); });
    if (piece && piece !== ".") square.classList.add(piece === piece.toUpperCase() ? "white-piece" : "black-piece");
    if (chess.lastMove?.to === at) {
      glyph.classList.add("piece-arrive");
      const fromCol = chess.lastMove.from.charCodeAt(0) - 97, fromRow = 8 - Number(chess.lastMove.from[1]);
      glyph.style.setProperty("--move-x", `${(fromCol - c) * 100}%`); glyph.style.setProperty("--move-y", `${(fromRow - r) * 100}%`);
    }
    if (chess.lastMove?.from === at || chess.lastMove?.to === at) square.classList.add("move-flash");
    if (chess.selected === at) square.classList.add("selected");
    if (chess.legalTargets.includes(at)) square.classList.add("move-target");
    square.setAttribute("role","gridcell"); square.setAttribute("aria-label",`${at}${piece && piece!=="."?`, ${piece}`:""}`);
    square.addEventListener("click",()=>clickChessSquare(r,c)); board.append(square);
  }
  chess.boardNode.replaceChildren(board);
}
function updateChessStatus() {
  if (!chess?.state) return;
  const state=chess.state;
  chess.status.textContent=state.checkmate?(state.turn==="w"?"Checkmate. Nexus wins.":"Checkmate. You win."):state.draw?"Draw.":state.check?"Check. Your move.":state.turn==="w"?"Your move.":"Nexus is thinking…";
  chess.moveLog.textContent=state.pgn||"Moves will appear here.";
}
function clickChessSquare(r,c) {
  if(!chess||chess.state?.over||chess.waiting||chess.state?.turn!=="w")return;
  const at=chessSquareAt(r,c),piece=chess.state.board[r][c];
  if(chess.selected&&chess.legalTargets.includes(at)){void sendChessMove(chess.selected,at);return;}
  if(piece!=="."&&piece===piece.toUpperCase()){
    chess.selected=at; chess.legalTargets=chess.state.legalMoves.filter(move=>move.from===at).map(move=>move.to); drawChess();
  }else{chess.selected=null;chess.legalTargets=[];drawChess();}
}
async function sendChessMove(from,to){
  const game=chess;if(!game)return;game.waiting=true;game.status.textContent="Nexus is considering its reply…";drawChess();
  try{
    const response=await fetch("/api/chess",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({fen:game.state.fen,from,to,promotion:"q",strength:game.strength})});
    const data=await response.json();if(!response.ok)throw new Error(data.error||"Move failed.");
    if(chess!==game)return;const captured=game.state.board[Number(to[1])<1?0:8-Number(to[1])][to.charCodeAt(0)-97]!==".";game.lastMove={from,to};game.state=data;game.selected=null;game.legalTargets=[];game.waiting=false;chessSound(captured?"capture":"move");if(data.over)chessSound(data.checkmate?"win":"draw");updateChessStatus();drawChess();
    if(data.blackMove){const text=`${data.blackMove.white} ${data.blackMove.black}`;game.moves.push(text);game.moveLog.textContent=`${data.pgn}\nNexus played ${data.blackMove.black}.`;history.push({role:"chess",content:`Chess moves: ${game.moves.join(" · ")}`});saveCurrentChat();}
  }catch(error){if(chess===game){game.waiting=false;game.status.textContent=error.message;drawChess();}}
}
async function startChess(){
  welcome.hidden=true;const row=addMessage("Chess game started. Legal moves, check, castling, en passant, promotion, and checkmate are enforced.","chess");
  const controls=document.createElement("div");controls.className="chess-controls";
  const strengthLabel=document.createElement("label");strengthLabel.textContent="Nexus strength";
  const strength=document.createElement("select");strength.setAttribute("aria-label","Nexus chess strength");
  [[1,"Casual"],[2,"Standard"],[3,"Strong"]].forEach(([value,label])=>{const option=document.createElement("option");option.value=value;option.textContent=label;strength.append(option);});
  const restart=document.createElement("button");restart.type="button";restart.className="test-again";restart.textContent="Restart game";strengthLabel.append(strength);controls.append(strengthLabel,restart);
  const status=document.createElement("p");status.className="chess-status";status.textContent="Starting chess…";
  const boardNode=document.createElement("div");boardNode.className="chess-board-host";
  const moveLog=document.createElement("pre");moveLog.className="chess-move-log";
  chess={state:null,selected:null,legalTargets:[],status,boardNode,moveLog,waiting:true,strength:2,moves:[]};
  strength.addEventListener("change",()=>{if(chess)chess.strength=Number(strength.value);});
  restart.addEventListener("click",()=>startChess());row.append(controls,status,boardNode,moveLog);
  try{const response=await fetch("/api/chess");const state=await response.json();if(!response.ok)throw new Error(state.error||"Could not start chess.");if(!chess)return;chess.state=state;chess.waiting=false;history.push({role:"chess",content:"Chess game started. You are White; Nexus is Black."});saveCurrentChat();updateChessStatus();drawChess();}
  catch(error){status.textContent=error.message;}
}

form.addEventListener("submit", (event) => { event.preventDefault(); submitMessage(input.value); });
input.addEventListener("input", () => { input.style.height = "auto"; input.style.height = `${Math.min(input.scrollHeight, 160)}px`; });
input.addEventListener("keydown", (event) => {
  if (!imageMenu.hidden) {
    const count = imageMenuKeys.length;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") { event.preventDefault(); imageMenuActive = event.key === "ArrowDown" ? (imageMenuActive + 1) % count : (imageMenuActive <= 0 ? count - 1 : imageMenuActive - 1); paintImageMenuActive(); return; }
    if (event.key === "Tab" || (event.key === "Enter" && !event.shiftKey && imageMenuActive >= 0)) { event.preventDefault(); pickImageTier(imageMenuKeys[Math.max(0, imageMenuActive)]); return; }
    if (event.key === "Escape") { event.preventDefault(); closeImageMenu(); return; }
  }
  if (event.key === "Enter" && !event.shiftKey) { event.preventDefault(); form.requestSubmit(); }
});
document.querySelectorAll(".suggestion").forEach((button) => button.addEventListener("click", () => submitMessage(button.textContent)));
document.querySelector("#new-chat").addEventListener("click", startNewChat);
document.querySelector("#generate-file").addEventListener("click", generateFile);
document.querySelector("#run-test").addEventListener("click", () => runTest());
document.querySelector("#run-training").addEventListener("click", runTraining);
document.querySelector("#training-source-mode").addEventListener("change", updateTrainingSourceUI);
document.querySelector("#choose-learn-file").addEventListener("click", () => document.querySelector("#learn-file-input").click());
document.querySelector("#learn-file-input").addEventListener("change", learnSelectedFile);
document.querySelector("#get-feedback-answer").addEventListener("click", showFeedbackAnswer);
document.querySelector("#save-feedback-answer").addEventListener("click", saveFeedbackAnswer);
document.querySelector("#refresh-learning-review").addEventListener("click", refreshLearningReview);
document.querySelector("#choose-training-assets").addEventListener("click", () => document.querySelector("#asset-training-input").click());
document.querySelector("#asset-training-input").addEventListener("change", async (event) => {
  const files = [...event.target.files].slice(0, 2000);
  const kind = trainCategory === "Image" ? "image" : trainCategory === "Sound" ? "sound" : null;
  if (!kind || !devTicket || !files.length) return;
  const status = document.querySelector("#asset-training-status");
  const label = document.querySelector("#asset-label").value.trim();
  setBusy(true);
  let saved = 0;
  try {
    for (const file of files) {
      if (file.size > 25_000_000) throw new Error(`${file.name} is over the 25 MB per-file limit.`);
      const bytes = new Uint8Array(await file.arrayBuffer());
      let binary = "";
      for (let start = 0; start < bytes.length; start += 0x8000) binary += String.fromCharCode(...bytes.subarray(start, start + 0x8000));
      const geometry = kind === "image" ? await imageGeometryFromFile(file) : null;
      const response = await fetch("/api/dev/asset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, kind, mime: file.type, name: file.name, label: label || file.name.replace(/\.[^.]+$/, ""), geometry, data: btoa(binary) }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `Could not save ${file.name}.`);
      saved++;
      status.textContent = `${saved} of ${files.length} files saved · ${data.saved.toLocaleString()} ${kind} references · ${kind === "image" ? "press Train image model when ready" : `${data.wordLinks} word links`}.`;
    }
  } catch (error) { status.textContent = `${saved} files saved. ${error.message}`; }
  finally { setBusy(false); event.target.value = ""; }
});
async function devPost(path, payload) {
  const response = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket, ...payload }) });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Request failed.");
  return data;
}
async function runOnlineImageTrain() {
  if (!devTicket || trainCategory !== "Image") return;
  const status = document.querySelector("#asset-training-status"), button = document.querySelector("#run-online-image-train");
  const query = document.querySelector("#online-image-query").value.trim();
  if (query.length < 2) { status.textContent = "Type what Nexus should learn to draw first, for example red fox."; return; }
  const level = document.querySelector("#online-image-level").value, autoTrain = document.querySelector("#online-image-autotrain").checked;
  let saved = 0, skipped = 0; const skipReasons = {};
  const skip = (reason) => { skipped++; skipReasons[reason] = (skipReasons[reason] || 0) + 1; };
  setBusy(true); button.disabled = true;
  try {
    status.textContent = `Searching openly licensed images of “${query}”…`;
    const search = await devPost("/api/dev/image-online/search", { query, level });
    /* Two downloads run at the same time; saving to the server is queued one at a time so the files never clash. */
    let next = 0, fatal = null, saveQueue = Promise.resolve();
    const worker = async () => {
      while (!fatal && next < search.candidates.length && saved < search.wanted) {
        const candidate = search.candidates[next++];
        try {
          status.textContent = `Downloading 2 at a time · ${saved} of ${search.wanted} saved for “${query}”${skipped ? ` · ${skipped} skipped` : ""}…`;
          const got = await devPost("/api/dev/image-online/fetch", { batchId: search.batchId, index: candidate.index });
          if (got.skipped) { skip(got.skipped); await waitMs(300); continue; }
          const geometry = await imageGeometryFromFile(await (await fetch(`data:${got.mime};base64,${got.data}`)).blob());
          if (!geometry) { skip("the browser could not read the image"); continue; }
          if (saved >= search.wanted) break;
          saved++;
          const job = saveQueue.then(() => devPost("/api/dev/asset", { kind: "image", mime: got.mime, name: "", label: query, geometry, data: got.data, source: got.source }));
          saveQueue = job.catch(() => {});
          try { await job; } catch (error) { saved--; throw error; }
          await waitMs(250);
        } catch (error) { fatal = fatal || error; }
      }
    };
    await Promise.all([worker(), worker()]);
    if (fatal) throw fatal;
    let message = saved ? `Saved ${saved} of ${search.wanted} images for “${query}”${skipped ? ` (${skipped} skipped as duplicates or unusable files)` : ""}.` : `Found ${search.candidates.length} images for “${query}” but none could be saved${Object.keys(skipReasons).length ? ` (most common reason: ${Object.entries(skipReasons).sort((a, b) => b[1] - a[1])[0][0]})` : ""}. Wait a minute and try again, or try different words.`;
    if (saved && autoTrain) { status.textContent = `${message} Training the image model…`; message += ` ${(await devPost("/api/dev/image-train", {})).message}`; }
    else if (saved) message += " Press Train image model to teach Nexus these references.";
    status.textContent = message;
  } catch (error) { status.textContent = `${saved} images saved. ${error.message}`; }
  finally { setBusy(false); button.disabled = false; }
}
document.querySelector("#run-online-image-train").addEventListener("click", runOnlineImageTrain);
document.querySelector("#train-image-model").addEventListener("click", async () => {
  if (!devTicket) return;
  const button = document.querySelector("#train-image-model"), status = document.querySelector("#asset-training-status"); button.disabled = true; status.textContent = "Training the geometry reference model…";
  try { const response = await fetch("/api/dev/image-train", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ticket: devTicket }) }); const data = await response.json(); if (!response.ok) throw new Error(data.error || "Image training failed."); status.textContent = `${data.message} This is caption-matched reference geometry, not a general diffusion model.`; }
  catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
});
document.querySelector("#train-level").addEventListener("change", updateTokenAmount);
document.querySelector("#train-times").addEventListener("input", updateTokenAmount);
document.querySelector("#test-level").addEventListener("change", updateTestTokenAmount);
document.querySelector("#test-times").addEventListener("input", (event) => { event.target.value = Math.min(50, Math.max(1, Number(event.target.value) || 1)); updateTestTokenAmount(); });
function openSettings() {
  updateAccountSettings();
  renderCodeUsageSettings();
  document.querySelector("#personality").value = personality || window.sessionPersonality || "";
  document.querySelector("#theme-select").value = savedTheme();
  try {
    document.querySelector("#memory-text").value = localStorage.getItem(memoryStorageKey()) || "";
    document.querySelector("#memory-enabled").checked = localStorage.getItem(`${memoryStorageKey()}-enabled`) === "true";
  } catch { document.querySelector("#memory-text").value = ""; document.querySelector("#memory-enabled").checked = false; }
  openModal("settings-modal");
  refreshBrainConsole();
}
document.querySelector("#settings-open").addEventListener("click", openSettings);
document.querySelector("#upgrade-plan").addEventListener("click", (event) => {
  const options = document.querySelector("#plan-options");
  options.hidden = !options.hidden;
  event.currentTarget.setAttribute("aria-expanded", String(!options.hidden));
});
document.querySelectorAll("[data-select-plan]").forEach((button) => button.addEventListener("click", () => {
  const plan = button.dataset.selectPlan;
  if (!Object.hasOwn(codePlans, plan)) return;
  try { localStorage.setItem(`${codePlanKey}:${accountStorageSuffix()}`, plan); } catch {}
  document.querySelector("#plan-options").hidden = true;
  document.querySelector("#upgrade-plan").setAttribute("aria-expanded", "false");
  const modelNeeded = modelPlanNeed(selectedModel);
  if (modelNeeded && !planAllows(modelNeeded)) { planToast(`${selectedModel} needs a ${modelNeeded} plan or higher, so I switched you to Nexus 1.0.`); setSelectedModel("Nexus 1.0"); }
  renderCodeUsageSettings();
}));
document.querySelector("#theme-select").addEventListener("change", (event) => applyTheme(event.target.value));
document.querySelector("#save-settings").addEventListener("click", saveSettings);
document.querySelector("#inspect-brain").addEventListener("click", refreshBrainConsole);
document.querySelector("#connection-domain").addEventListener("change", refreshBrainConsole);
document.querySelector("#brain-view").addEventListener("change", refreshBrainConsole);
document.querySelector("#bridge-detail")?.addEventListener("change", refreshBrainConsole);
const bridgeCanvas = document.querySelector("#brain-canvas");
function updateBridgeZoom() {
  const ring = ["circle", "square"].includes(bridgeCanvas.dataset.view);
  brainZoom = Math.min(ring ? 6 : 2.5, Math.max(ring ? 0.5 : 0.65, brainZoom));
  const map = bridgeCanvas.querySelector("svg");
  if (map && ring) map.style.width = `${Math.round(brainZoom * 100)}%`;
  else if (map) map.style.transform = `scale(${brainZoom})`;
}
document.querySelector("#bridge-zoom-in").addEventListener("click", () => { brainZoom += 0.15; updateBridgeZoom(); });
document.querySelector("#bridge-zoom-out").addEventListener("click", () => { brainZoom -= 0.15; updateBridgeZoom(); });
document.querySelector("#bridge-zoom-reset").addEventListener("click", () => { brainZoom = 1; updateBridgeZoom(); });
bridgeCanvas.addEventListener("wheel", (event) => { if (!event.ctrlKey) return; event.preventDefault(); brainZoom += event.deltaY < 0 ? 0.08 : -0.08; updateBridgeZoom(); }, { passive: false });
document.querySelector("#forget-memory").addEventListener("click", () => {
  try { localStorage.removeItem(memoryStorageKey()); localStorage.removeItem(`${memoryStorageKey()}-enabled`); } catch {}
  document.querySelector("#memory-text").value = ""; document.querySelector("#memory-enabled").checked = false;
});
document.querySelector("#image-open").addEventListener("click", () => { if (userProfile) openModal("image-modal"); });
document.querySelector("#make-image").addEventListener("click", createImage);
document.querySelector("#sidebar-toggle").addEventListener("click", () => document.querySelector("#sidebar").classList.toggle("open"));

document.querySelectorAll("#train-times, #test-times").forEach((element) => element.addEventListener("change", () => {
  element.value = Math.min(50, Math.max(1, Number(element.value) || 1));
}));

updateTokenAmount();
updateTestTokenAmount();
setSignedIn(null);
initializeGoogle();

// ---------- Reasoning levels + reasoning links (added) ----------
const reasoningStorageKey = "nexus-reasoning-level";
let reasoningLevel = "Off";
try { const saved = localStorage.getItem(reasoningStorageKey); if (["Off", "Low", "Medium", "High", "Ultra"].includes(saved)) reasoningLevel = saved; } catch {}
function reasoningCapText(level = reasoningLevel, model = selectedModel) {
  const caps = model === "Nexus Minis" ? { Low: 0.25, Medium: 0.5, High: 0.75, Ultra: 1 } : { Low: 2.5, Medium: 5, High: 7.5, Ultra: 10 };
  const work = { Low: "one draft · reread and revise", Medium: "three drafts · revise and compare", High: "Medium work + one final reread", Ultra: "High work + two more rereads" };
  return level === "Off" ? "Reasoning off" : `${level} · ${work[level]} · up to ${caps[level]}% of all CPU cores`;
}
function injectReasoningControls() {
  const host = document.querySelector(".composer-tools") || form;
  if (host && !document.querySelector("#reasoning-level")) {
    const label = document.createElement("label");
    label.className = "reasoning-pick";
    label.style.cssText = "display:inline-flex;align-items:center;gap:6px;font-size:11px;color:#aeb2c2";
    label.append("Reasoning ");
    const select = document.createElement("select");
    select.id = "reasoning-level";
    select.className = "mini-select";
    select.setAttribute("aria-label", "Reasoning level");
    select.style.cssText = "padding:6px 8px;border:1px solid rgba(255,255,255,.12);border-radius:8px;color:inherit;background:#11141e;font-size:11px";
    for (const level of ["Off", "Low", "Medium", "High", "Ultra"]) { const option = document.createElement("option"); option.value = level; option.textContent = level; select.append(option); }
    select.value = reasoningLevel;
    select.title = reasoningCapText();
    select.addEventListener("change", () => { reasoningLevel = select.value; select.title = reasoningCapText(); try { localStorage.setItem(reasoningStorageKey, reasoningLevel); } catch {} });
    label.append(select);
    host.append(label);
  }
  const view = document.querySelector("#brain-view");
  if (view && ![...view.options].some((option) => option.value === "reasoning")) { const option = document.createElement("option"); option.value = "reasoning"; option.textContent = "Reasoning links"; view.append(option); }
}
function reasoningSvg(reasoning) {
  const empty = (text) => `<svg xmlns="http://www.w3.org/2000/svg" width="100%" viewBox="0 0 1000 120"><rect width="1000" height="120" fill="#0d1119"/><text x="24" y="60" fill="#aeb2c2" font-size="14">${escapeXml(text)}</text></svg>`;
  if (!reasoning?.graph?.nodes?.length) return empty("No reasoning run yet. Pick a Reasoning level, send a message, then inspect again.");
  const { nodes, edges } = reasoning.graph;
  const column = { prompt: 0, context: 0, intent: 1, term: 2, candidate: 3, check: 4, refine: 5, answer: 6 };
  const colors = { prompt: "#9b8cff", context: "#c7a6ff", intent: "#7fb2ff", term: "#6fd3c0", candidate: "#c6c9d6", check: "#d6b16a", refine: "#ff9ec4", answer: "#7ee787" };
  const edgeColors = { selected: "#39d98a", rejected: "#ff7b7b66", supports: "#6fd3c088", extracts: "#9b8cff66", classifies: "#7fb2ff88", resolves: "#c7a6ff88" };
  const columns = {};
  nodes.forEach((node) => { (columns[column[node.type] ?? 3] ||= []).push(node); });
  const rows = Math.max(...Object.values(columns).map((list) => list.length));
  const steps = reasoning.steps || [];
  const graphHeight = Math.max(300, rows * 46 + 90), height = graphHeight + 60 + steps.length * 20, width = 1100;
  const pos = new Map();
  for (const [col, list] of Object.entries(columns)) list.forEach((node, i) => pos.set(node.id, { x: 90 + Number(col) * 150, y: 70 + (i + (rows - list.length) / 2) * 46 }));
  const lines = edges.map((edge) => {
    const a = pos.get(edge.from), b = pos.get(edge.to);
    if (!a || !b) return "";
    const mid = (a.x + b.x) / 2;
    return `<path d="M${a.x} ${a.y} C${mid} ${a.y} ${mid} ${b.y} ${b.x} ${b.y}" fill="none" stroke="${edgeColors[edge.kind] || "#64748b"}" stroke-width="${edge.kind === "selected" ? 2.6 : 1.2}"><title>${escapeXml(`${edge.kind} · weight ${Number(edge.weight || 1).toFixed(2)}`)}</title></path>`;
  }).join("");
  const dots = nodes.map((node) => {
    const p = pos.get(node.id), label = node.label.length > 22 ? `${node.label.slice(0, 21)}…` : node.label;
    return `<g tabindex="0"><title>${escapeXml(node.title || node.label)}</title><circle cx="${p.x}" cy="${p.y}" r="${node.type === "candidate" ? 6 : 8}" fill="${colors[node.type] || "#fff"}"/><text x="${p.x}" y="${p.y - 13}" text-anchor="middle" fill="#c6c9d6" font-size="10">${escapeXml(label)}</text></g>`;
  }).join("");
  const stepText = steps.map((step, i) => `<text x="24" y="${graphHeight + 40 + i * 20}" fill="#aeb2c2" font-size="11">${escapeXml(`${i + 1}. ${step}`.slice(0, 170))}</text>`).join("");
  const cap = `${reasoning.model} · ${reasoning.level} reasoning · ${reasoning.candidates} drafts · best ${reasoning.bestScore}/100 · CPU ${reasoning.measuredCpuPercent}% of all cores (cap ${reasoning.targetCpuPercent}%)`;
  return `<svg xmlns="http://www.w3.org/2000/svg" class="reasoning-map" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><rect width="100%" height="100%" fill="#0d1119"/><text x="24" y="30" fill="#f4f5fb" font-size="13" font-weight="700">${escapeXml(cap)}</text><text x="24" y="48" fill="#777d8d" font-size="10">prompt → intent/terms → candidate drafts → verify → answer · green = chosen path, red = rejected drafts · hover nodes for detail</text>${lines}${dots}${stepText}</svg>`;
}
function addReasoningNote(row, reasoning) {
  const note = document.createElement("p");
  note.className = "correction-note";
  note.textContent = `${reasoning.level} reasoning · ${reasoning.candidates} drafts checked · CPU ${reasoning.measuredCpuPercent}% of all cores (cap ${reasoning.targetCpuPercent}%) · ${reasoning.seconds}s `;
  const button = document.createElement("button");
  button.type = "button"; button.textContent = "View reasoning links";
  button.style.cssText = "margin-left:6px;padding:3px 8px;border:1px solid #9b8cff70;border-radius:7px;color:inherit;background:#9b8cff18;font-size:10px;cursor:pointer";
  button.addEventListener("click", () => {
    const view = document.querySelector("#brain-view");
    if (view) view.value = "reasoning";
    try { openModal("settings-modal"); } catch {}
    refreshBrainConsole();
  });
  note.append(button);
  row.append(note);
}
injectReasoningControls();

/* ---- /Animate: 30fps video, up to 30 seconds. Video references stay in this browser (IndexedDB). ---- */
const ANIM_TIERS = { VL: 144, L: 240, M: 360, H: 480, VH: 720, UR: 1080 };
const ANIM_PLAN = { VL: "Free", L: "Free", M: "Free", H: "Free", VH: "Pro", UR: "Ultra" };
const ANIM_FPS = 30, ANIM_MAX_SECONDS = 30;
let animating = false;

function videoDb(mode, run) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open("nexus-video-refs", 1);
    open.onupgradeneeded = () => open.result.createObjectStore("videos", { keyPath: "id", autoIncrement: true });
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const db = open.result, tx = db.transaction("videos", mode), request = run(tx.objectStore("videos"));
      tx.oncomplete = () => { db.close(); resolve(request.result); };
      tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
    };
  });
}
const videoWords = (text) => String(text).toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
async function findVideoReference(prompt) {
  const wanted = new Set(videoWords(prompt));
  let best = [], bestScore = 0;
  for (const item of await videoDb("readonly", (store) => store.getAll())) {
    const words = videoWords(item.label), score = words.filter((word) => wanted.has(word)).length / (words.length || 1);
    if (score > bestScore) { best = [item]; bestScore = score; } else if (score && score === bestScore) best.push(item);
  }
  return best.length ? best[Math.floor(Math.random() * best.length)] : null;
}
function openVideo(blob) {
  return new Promise((resolve, reject) => {
    const video = document.createElement("video"), url = URL.createObjectURL(blob);
    video.muted = true; video.loop = true; video.playsInline = true; video.preload = "auto";
    video.onloadeddata = () => video.videoWidth ? resolve({ video, url }) : reject(new Error("That file has no video picture."));
    video.onerror = () => { URL.revokeObjectURL(url); reject(new Error("This browser cannot play that video format.")); };
    video.src = url;
  });
}
async function saveVideoReference(blob, label, source) {
  const { video, url } = await openVideo(blob);
  video.removeAttribute("src"); URL.revokeObjectURL(url);
  await videoDb("readwrite", (store) => store.add({ label, blob, source }));
}

function trainVideoFromFiles(label) {
  const picker = document.createElement("input"); picker.type = "file"; picker.accept = "video/*"; picker.multiple = true;
  picker.addEventListener("change", async () => {
    let saved = 0; const failed = [];
    for (const file of picker.files) {
      try {
        if (file.size > 200_000_000) throw new Error("over 200 MB");
        await saveVideoReference(file, label || file.name.replace(/\.[^.]+$/, ""), "your file"); saved++;
      } catch (error) { failed.push(`${file.name}: ${error.message}`); }
    }
    addMessage(`Saved ${saved} video reference${saved === 1 ? "" : "s"}.${failed.length ? ` Not saved: ${failed.join("; ")}` : ""}`, "assistant");
  });
  const row = addMessage("Choose the videos Nexus should learn from.", "assistant");
  const button = document.createElement("button"); button.type = "button"; button.className = "upload-button"; button.textContent = "Choose videos";
  button.addEventListener("click", () => picker.click()); row.append(button);
}

/* Online Train uses Wikimedia Commons, where videos are openly licensed. */
async function trainVideoOnline(query) {
  const status = addMessage(`Searching Wikimedia Commons for “${query}” videos…`, "assistant");
  const params = new URLSearchParams({ action: "query", format: "json", origin: "*", generator: "search", gsrsearch: `filetype:video ${query}`, gsrnamespace: "6", gsrlimit: "12", prop: "videoinfo", viprop: "url|size|derivatives" });
  try {
    const response = await fetch(`https://commons.wikimedia.org/w/api.php?${params}`);
    if (!response.ok) throw new Error(`Search failed (${response.status}).`);
    const pages = Object.values((await response.json()).query?.pages || {});
    const sources = [];
    let saved = 0;
    for (const page of pages) {
      if (saved >= 3) break;
      const info = page.videoinfo?.[0]; if (!info) continue;
      const small = (info.derivatives || []).filter((d) => d.height >= 240 && d.height <= 480 && /webm/.test(d.type)).sort((a, b) => b.height - a.height)[0];
      const link = small?.src || (info.size < 40_000_000 ? info.url : null); if (!link) continue;
      try {
        const file = await fetch(link); if (!file.ok) continue;
        const blob = await file.blob(); if (blob.size > 100_000_000) continue;
        await saveVideoReference(blob, query, info.descriptionurl); saved++; sources.push(info.descriptionurl);
      } catch {}
    }
    addMessage(saved ? `Saved ${saved} video reference${saved === 1 ? "" : "s"} for “${query}”. Sources and licenses:\n${sources.join("\n")}` : `No usable videos found for “${query}”. Try a simpler word.`, "assistant");
  } catch (error) { addMessage(`Online video training failed: ${error.message}`, "assistant"); }
  finally { status.remove(); }
}

function parseAnimateRequest(raw) {
  const match = raw.match(/\b(\d+(?:\.\d+)?)\s*(?:s|sec|secs|seconds?)\b/i);
  const asked = match ? Number(match[1]) : 5;
  const prompt = (match ? raw.replace(match[0], "") : raw).replace(/\s+(?:for)?\s*$/i, "").trim();
  return { prompt, asked, seconds: Math.min(ANIM_MAX_SECONDS, Math.max(1, asked)) };
}

async function recordCanvas(canvas, seconds, drawFrame, onProgress) {
  const type = ["video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm", "video/mp4"].find((t) => window.MediaRecorder?.isTypeSupported(t));
  if (!type || !canvas.captureStream) throw new Error("This browser cannot record video. Try Chrome, Edge or Firefox.");
  drawFrame(0);
  const stream = canvas.captureStream(ANIM_FPS), chunks = [];
  const recorder = new MediaRecorder(stream, { mimeType: type, videoBitsPerSecond: Math.round(canvas.width * canvas.width * ANIM_FPS * 0.12) });
  recorder.ondataavailable = (event) => { if (event.data.size) chunks.push(event.data); };
  const stopped = new Promise((resolve, reject) => { recorder.onstop = resolve; recorder.onerror = () => reject(new Error("Recording failed.")); });
  recorder.start();
  const start = performance.now(), total = Math.round(seconds * ANIM_FPS);
  for (let frame = 0; frame < total; frame++) {
    drawFrame(frame / total);
    if (frame % ANIM_FPS === 0) onProgress(frame / ANIM_FPS);
    await waitMs(Math.max(0, start + (frame + 1) * 1000 / ANIM_FPS - performance.now()));
  }
  recorder.stop(); await stopped; stream.getTracks().forEach((track) => track.stop());
  return new Blob(chunks, { type: type.split(";")[0] });
}

async function createAnimationInChat(raw, tierKey) {
  const { prompt, asked, seconds } = parseAnimateRequest(raw);
  if (!prompt) { addMessage("Say what to animate, for example /Animate: a cat running 10s", "assistant"); return; }
  const tier = tierKey || "H", size = ANIM_TIERS[tier];
  if (!planAllows(ANIM_PLAN[tier])) { blockedInChat(lockedText(`/Animate${tier} (${size}×${size})`, ANIM_PLAN[tier])); return; }
  const command = `/Animate${tierKey || ""}: ${raw}`;
  welcome.hidden = true; addMessage(command, "user");
  animating = true; setBusy(true);
  const status = addMessage("Preparing the video…", "assistant"), note = document.createElement("p"); note.className = "correction-note"; status.append(note);
  let opened = null;
  try {
    const canvas = document.createElement("canvas"); canvas.width = canvas.height = size;
    const ctx = canvas.getContext("2d"), reference = await findVideoReference(prompt);
    let drawFrame, how;
    if (reference) {
      opened = await openVideo(reference.blob);
      const video = opened.video; await video.play();
      drawFrame = () => drawCover(canvas, video, video.videoWidth, video.videoHeight);
      how = `Rendered from your “${reference.label}” video reference (cropped to a square and looped).`;
    } else {
      const still = (await renderImageCanvas(prompt, size)).canvas;
      drawFrame = (t) => {
        const phase = t * seconds * Math.PI / 2, zoom = 1.08 + 0.04 * Math.sin(phase), extra = size * (zoom - 1);
        ctx.drawImage(still, -extra / 2 + Math.sin(phase * 0.7) * size * 0.015, -extra / 2, size * zoom, size * zoom);
      };
      how = "No video reference matched, so this is a still picture with camera movement. Use /AnimateTrain to teach it real motion.";
    }
    const blob = await recordCanvas(canvas, seconds, drawFrame, (done) => { note.textContent = `Recording ${done} of ${seconds} seconds. Keep this tab visible.`; });
    status.remove();
    const row = addMessage(`${how}${asked > ANIM_MAX_SECONDS ? ` Length was limited to ${ANIM_MAX_SECONDS} seconds.` : ""}`, "assistant");
    const player = document.createElement("video"); player.controls = true; player.loop = true; player.playsInline = true; player.src = URL.createObjectURL(blob); player.style.maxWidth = "100%"; player.style.width = "480px";
    const link = document.createElement("a"); link.className = "download-file"; link.href = player.src; link.download = `nexus-video-${size}.${blob.type.includes("mp4") ? "mp4" : "webm"}`; link.textContent = `Download video (${size}×${size}, ${seconds}s)`;
    row.append(player, link);
    history.push({ role: "user", content: command }, { role: "assistant", content: `Created a ${seconds}s ${size}×${size} video.` }); saveCurrentChat();
  } catch (error) { status.remove(); addMessage(`Could not make that video: ${error.message}`, "assistant"); }
  finally {
    if (opened) { opened.video.pause(); URL.revokeObjectURL(opened.url); }
    animating = false; setBusy(false);
  }
}

/* Returns true when the message was an /Animate command. */
function handleAnimateCommand(text) {
  const train = text.match(/^\/AnimateTrain\b\s*(online)?\s*:?\s*([\s\S]*)$/i);
  const make = text.match(/^\/Animate(VH|VL|UR|HR|L|M|H)?(?::\s*|\s+|$)([\s\S]*)$/i);
  if (!train && !make) return false;
  if (animating) return true;
  if (!userProfile) { addMessage("Sign in to use the video tool.", "assistant"); return true; }
  input.value = ""; welcome.hidden = true;
  if (make) { createAnimationInChat(make[2].trim(), make[1]?.toUpperCase().replace("HR", "H")); return true; }
  const label = train[2].trim();
  if (/(?:youtube\.com|youtu\.be)\//i.test(label)) addMessage("Nexus can’t train from YouTube links, because downloading videos there breaks YouTube’s terms. Upload a video you have the right to use with /AnimateTrain: label.", "assistant");
  else if (!train[1]) trainVideoFromFiles(label);
  else if (label) trainVideoOnline(label);
  else addMessage("Add a search word, for example /AnimateTrain online: ocean waves", "assistant");
  return true;
}
