// Nexus symbolic reasoner: exact math (BigInt rationals) and graph-based logic.
// No dependencies and no sampling. It returns null for anything it cannot parse
// completely, so the language generator handles that message instead.
// As a worker thread it keeps the CPU duty cycle (work a little, sleep a lot).
import { parentPort } from "node:worker_threads";

// ---------- Exact rational arithmetic ----------
const MAX_BITS = 20000;
const gcd = (a, b) => { a = a < 0n ? -a : a; b = b < 0n ? -b : b; while (b) [a, b] = [b, a % b]; return a; };
function rat(n, d = 1n) {
  if (d === 0n) throw new Error("divide-by-zero");
  if (d < 0n) { n = -n; d = -d; }
  const g = gcd(n, d) || 1n;
  n /= g; d /= g;
  if (n.toString(2).length > MAX_BITS || d.toString(2).length > MAX_BITS) throw new Error("too-large");
  return { n, d };
}
const add = (x, y) => rat(x.n * y.d + y.n * x.d, x.d * y.d);
const neg = (x) => ({ n: -x.n, d: x.d });
const sub = (x, y) => add(x, neg(y));
const mul = (x, y) => rat(x.n * y.n, x.d * y.d);
const div = (x, y) => rat(x.n * y.d, x.d * y.n);
const isZero = (x) => x.n === 0n;
function parseNumber(text) {
  const [whole, fraction = ""] = text.split(".");
  return rat(BigInt((whole || "0") + fraction), 10n ** BigInt(fraction.length));
}
function format(x) {
  if (x.d === 1n) return String(x.n);
  const sign = x.n < 0n ? "-" : "";
  const n = x.n < 0n ? -x.n : x.n;
  let rest = x.d, twos = 0, fives = 0;
  while (rest % 2n === 0n) { rest /= 2n; twos++; }
  while (rest % 5n === 0n) { rest /= 5n; fives++; }
  const terminating = rest === 1n && Math.max(twos, fives) <= 30;
  const places = terminating ? Math.max(twos, fives) : 6;
  const scale = 10n ** BigInt(places);
  const scaled = (n * scale * 2n + x.d) / (x.d * 2n);
  const decimal = `${sign}${scaled / scale}.${String(scaled % scale).padStart(places, "0")}`;
  return terminating ? decimal : `${sign}${n}/${x.d} (≈ ${decimal})`;
}

// ---------- Expression parser: every value is a*v + b ----------
const constant = (b) => ({ a: rat(0n), b });
const isConstant = (value) => isZero(value.a);

function lex(source) {
  const tokens = source.match(/\d+(?:\.\d+)?|\.\d+|[A-Za-z]+|[-+*/^%()=]|\S/g) || [];
  return tokens.every((t) => /^(?:\d+(?:\.\d+)?|\.\d+|[A-Za-z]|[-+*/^%()=])$/.test(t)) ? tokens : null;
}

function parseLinear(tokens, state) {
  let at = 0, depth = 0;
  const peek = () => tokens[at];
  const fail = () => { throw new Error("unparsed"); };
  const startsOperand = (t) => t !== undefined && /^(?:[A-Za-z]|\()$/.test(t);

  function sum() {
    if (++depth > 40) fail();
    let left = product();
    while (peek() === "+" || peek() === "-") {
      const op = tokens[at++];
      const right = product();
      if (right.percent) fail(); // "200 + 15%" is ambiguous, so do not guess
      left = op === "+" ? { a: add(left.a, right.a), b: add(left.b, right.b) } : { a: sub(left.a, right.a), b: sub(left.b, right.b) };
    }
    depth--;
    return left;
  }
  function times(x, y) {
    if (!isConstant(x) && !isConstant(y)) fail(); // not linear
    return isConstant(x) ? { a: mul(x.b, y.a), b: mul(x.b, y.b) } : { a: mul(y.b, x.a), b: mul(y.b, x.b) };
  }
  function product() {
    let left = unary(), divided = false;
    for (;;) {
      if (peek() === "*") { at++; left = times(left, unary()); }
      else if (peek() === "/") {
        at++;
        const right = unary();
        if (!isConstant(right)) fail();
        left = { a: div(left.a, right.b), b: div(left.b, right.b) };
        divided = true;
      } else if (startsOperand(peek())) {
        if (divided) fail(); // "1/2x" and "6/2(3)" are ambiguous
        left = times(left, power());
      } else return left;
    }
  }
  function unary() {
    if (peek() === "-") { at++; const v = unary(); return { a: neg(v.a), b: neg(v.b) }; }
    if (peek() === "+") { at++; return unary(); }
    return power();
  }
  function power() {
    const base = postfix();
    if (peek() !== "^") return base;
    at++;
    const exponent = unary();
    if (!isConstant(exponent) || exponent.b.d !== 1n) fail();
    const e = exponent.b.n;
    if (e === 1n) return base;
    if (!isConstant(base) || e > 1000n || e < -1000n || (isZero(base.b) && e <= 0n)) fail();
    const size = BigInt(Math.max(base.b.n.toString(2).length, base.b.d.toString(2).length));
    const count = e < 0n ? -e : e;
    if (size * count > BigInt(MAX_BITS)) throw new Error("too-large");
    const result = rat(base.b.n ** count, base.b.d ** count);
    return constant(e < 0n ? div(rat(1n), result) : result);
  }
  function postfix() {
    let value = primary();
    while (peek() === "%") { at++; value = { a: div(value.a, rat(100n)), b: div(value.b, rat(100n)), percent: true }; }
    return value;
  }
  function primary() {
    const t = tokens[at++];
    if (t === undefined) fail();
    if (/^[\d.]/.test(t)) { if (t.length > 1000) throw new Error("too-large"); return constant(parseNumber(t)); }
    if (/^[A-Za-z]$/.test(t)) {
      if (state.variable && state.variable !== t) fail(); // one variable only
      state.variable = t;
      return { a: rat(1n), b: rat(0n) };
    }
    if (t === "(") {
      const value = sum();
      if (tokens[at++] !== ")") fail();
      return { a: value.a, b: value.b };
    }
    return fail();
  }
  const value = sum();
  if (at !== tokens.length) fail();
  return value;
}

function normalizeMath(text) {
  let s = text.trim().replace(/[−–]/g, "-").replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/\*\*/g, "^").replace(/’/g, "'");
  s = s.replace(/\b\d{1,3}(?:,\d{3})+\b/g, (m) => m.replace(/,/g, ""));
  s = s.replace(/(?:\s*(?:\bplease\b|[?!.]|=\s*\?|=\s*$))+\s*$/i, "");
  const lead = /^(?:hey|nexus|please|can you|could you|what is|what's|whats|how much is|calculate|compute|evaluate|work out|simplify|solve for [a-z]\b|solve(?: the equation)?|find [a-z]\b(?: if| in| when)?)(?![A-Za-z])[\s,:]*/i;
  while (lead.test(s)) s = s.replace(lead, "");
  return s;
}

function solveMath(text) {
  if (text.length > 500) return null;
  let s = normalizeMath(text), suffix = "";
  let m;
  if ((m = s.match(/^(?:what )?percent(?:age)? of (.+?) is (.+)$/i))) { s = `(${m[2]}) / (${m[1]}) * 100`; suffix = "%"; }
  else if ((m = s.match(/^(.+?) is what percent(?:age)? of (.+)$/i))) { s = `(${m[1]}) / (${m[2]}) * 100`; suffix = "%"; }
  else if ((m = s.match(/^(increase|decrease|raise|reduce) (.+?) by (.+?)\s*(?:%|percent)$/i))) {
    s = `(${m[2]}) * (100 ${/^(?:increase|raise)$/i.test(m[1]) ? "+" : "-"} (${m[3]})) / 100`;
  }
  s = s.replace(/\bpercent\b/gi, "%").replace(/%\s*of\b/gi, "% *")
    .replace(/\bplus\b/gi, "+").replace(/\bminus\b/gi, "-").replace(/\b(?:times|multiplied by)\b/gi, "*")
    .replace(/\bdivided by\b/gi, "/").replace(/\bsquared\b/gi, "^2").replace(/\bcubed\b/gi, "^3");
  if (!s.includes("=")) s = s.replace(/(\d)\s+x\s+(?=\d)/g, "$1 * ");
  // Adjacent numbers ("2 3") are never implicit multiplication.
  if (/\d\s+[\d.]/.test(s)) return null;
  const tokens = lex(s);
  if (!tokens || !tokens.some((t) => /^\d|^\./.test(t)) || !/[-+*/^%=]|\d\s*\(|\)\s*\(/.test(s)) return null;

  try {
    const parts = s.split("=");
    if (parts.length > 2) return null;
    const state = { variable: "" };
    const sides = parts.map((part) => parseLinear(lex(part), state));
    if (sides.length === 1) {
      if (state.variable) return null;
      const answer = format(sides[0].b) + suffix;
      return { kind: "math", answer, reply: `${s.trim().replace(/% \*/g, "% of")} = ${answer}`, premises: [s.trim()], proof: [`Evaluated exactly: ${answer}`] };
    }
    const [left, right] = sides;
    const a = sub(left.a, right.a), c = sub(right.b, left.b); // a*v = c
    const equation = s.trim();
    if (!state.variable) {
      const truth = isZero(c);
      return { kind: "math", answer: truth ? "true" : "false", reply: `${truth ? "Yes" : "No"}, ${equation} is ${truth ? "true" : "false"}.`, premises: [equation], proof: [`Left = ${format(left.b)}, right = ${format(right.b)}`] };
    }
    const v = state.variable;
    if (isZero(a)) {
      const answer = isZero(c) ? `every value of ${v}` : "no solution";
      return { kind: "equation", answer, reply: `${equation} has ${isZero(c) ? `infinitely many solutions (${answer})` : answer}.`, premises: [equation], proof: ["The variable cancels out."] };
    }
    const solution = div(c, a);
    const check = add(mul(left.a, solution), left.b);
    const proof = [`Collect terms: (${format(a)})·${v} = ${format(c)}`, `Divide: ${v} = ${format(solution)}`, `Check: both sides equal ${format(check)}`];
    return { kind: "equation", answer: format(solution), reply: `${v} = ${format(solution)}\n${proof.join("\n")}`, premises: [equation], proof };
  } catch (error) {
    if (error.message === "divide-by-zero") return { kind: "math", answer: "undefined", reply: "That is undefined because it divides by zero.", premises: [s.trim()], proof: ["Division by zero"] };
    return null;
  }
}

// ---------- Logic and comparison solver ----------
const comparatives = {
  greater: ["value", 1], bigger: ["value", 1], larger: ["value", 1], more: ["value", 1],
  less: ["value", -1], smaller: ["value", -1], fewer: ["value", -1],
  taller: ["length", 1], longer: ["length", 1], shorter: ["length", -1],
  older: ["age", 1], younger: ["age", -1], faster: ["speed", 1], slower: ["speed", -1],
  heavier: ["weight", 1], lighter: ["weight", -1], richer: ["wealth", 1], poorer: ["wealth", -1],
  stronger: ["strength", 1], weaker: ["strength", -1]
};
const superlatives = {
  greatest: ["value", 1], biggest: ["value", 1], largest: ["value", 1], smallest: ["value", -1],
  tallest: ["length", 1], longest: ["length", 1], shortest: ["length", -1],
  oldest: ["age", 1], youngest: ["age", -1], fastest: ["speed", 1], slowest: ["speed", -1],
  heaviest: ["weight", 1], lightest: ["weight", -1], richest: ["wealth", 1], poorest: ["wealth", -1],
  strongest: ["strength", 1], weakest: ["strength", -1]
};
const words = Object.keys(comparatives).join("|");

function entity(text) {
  const name = text.trim().replace(/^(?:the|then)\s+/i, "");
  if (/^-?\d+(?:\.\d+)?$/.test(name)) return name;
  if (!/^[A-Za-z_][\w' -]{0,39}$/.test(name) || name.split(/\s+/).length > 4 || /\b(?:not|or|if|is|are)\b/i.test(name)) return null;
  return name;
}

// Returns a list of relations {from, to, strict, equal, dim}: "from > to" or "from >= to".
function parseRelations(clause) {
  const text = clause.trim();
  if (/>|<|=/.test(text)) {
    const parts = text.split(/\s*(>=|<=|>|<|==|=)\s*/);
    if (parts.length < 3 || parts.length % 2 === 0) return null;
    const relations = [];
    for (let i = 0; i + 2 < parts.length; i += 2) {
      const left = entity(parts[i]), op = parts[i + 1], right = entity(parts[i + 2]);
      if (!left || !right) return null;
      const equal = op === "=" || op === "==";
      const flip = op.startsWith("<");
      relations.push({ from: flip ? right : left, to: flip ? left : right, strict: op === ">" || op === "<", equal, dim: "value" });
    }
    return relations;
  }
  let m = text.match(new RegExp(`^(.+?)\\s+(?:is|are)\\s+(${words})\\s+than\\s+(or equal to\\s+)?(.+)$`, "i"));
  if (m) {
    const left = entity(m[1]), right = entity(m[4]);
    if (!left || !right) return null;
    const [dim, direction] = comparatives[m[2].toLowerCase()];
    return [{ from: direction > 0 ? left : right, to: direction > 0 ? right : left, strict: !m[3], equal: false, dim }];
  }
  m = text.match(/^(.+?)\s+(?:equals|is equal to|is the same as)\s+(.+)$/i);
  if (m) {
    const left = entity(m[1]), right = entity(m[2]);
    return left && right ? [{ from: left, to: right, strict: false, equal: true, dim: "value" }] : null;
  }
  return null;
}

function literal(clause) {
  let text = clause.trim().toLowerCase().replace(/’/g, "'")
    .replace(/\bcan't\b|\bcannot\b/g, "can not").replace(/\bwon't\b/g, "will not").replace(/n't\b/g, " not").replace(/\bit's\b/g, "it is")
    .replace(/^(?:(?:then|also|so|and|given that|suppose|assume)\s+)+/, "").replace(/\bthe\s+/g, "").replace(/\s+/g, " ");
  let negated = false;
  if (/^it is not (?:true|the case) that /.test(text)) { negated = true; text = text.replace(/^it is not (?:true|the case) that /, ""); }
  if (/ is false$/.test(text)) { negated = !negated; text = text.replace(/ is false$/, ""); }
  text = text.replace(/ is true$/, "");
  const parts = text.split(" ");
  const kept = parts.filter((word) => word !== "not");
  if ((parts.length - kept.length) % 2) negated = !negated;
  const atom = kept.join(" ");
  if (!atom || kept.length > 12 || !/^[\w' -]+$/.test(atom)) return null;
  return { atom, negated };
}

// Directed graph with integer node ids. Edges are [target, strict(0|1)].
function makeGraph() {
  const ids = new Map(), names = [], edges = [];
  const id = (name) => {
    const key = name.toLowerCase();
    if (!ids.has(key)) { ids.set(key, names.length); names.push(name); edges.push([]); }
    return ids.get(key);
  };
  // Shortest path from -> to. With needStrict it must use at least one strict edge.
  const path = (from, to, needStrict = false) => {
    const queue = [{ node: from, strict: 0, trail: [] }];
    const seen = new Set([from * 2]);
    for (let head = 0; head < queue.length; head++) {
      const { node, strict, trail } = queue[head];
      if (node === to && (!needStrict || strict)) return trail;
      for (const [next, edgeStrict] of edges[node]) {
        const s = strict | edgeStrict, key = next * 2 + s;
        if (seen.has(key)) continue;
        seen.add(key);
        queue.push({ node: next, strict: s, trail: [...trail, [node, next, edgeStrict]] });
      }
    }
    return null;
  };
  return { ids, names, edges, id, path };
}

function comparisonGraph(relations, dim, extra) {
  const graph = makeGraph();
  for (const r of relations) {
    if (r.dim !== dim && !r.equal) continue;
    const from = graph.id(r.from), to = graph.id(r.to);
    graph.edges[from].push([to, r.strict ? 1 : 0]);
    if (r.equal) graph.edges[to].push([from, 0]);
  }
  for (const name of extra) graph.id(name);
  // Numbers order themselves.
  const numbers = graph.names.map((name, id) => ({ id, name })).filter((x) => /^-?\d/.test(x.name))
    .map((x) => { const v = parseNumber(x.name.replace("-", "")); return { id: x.id, v: x.name.startsWith("-") ? neg(v) : v }; })
    .sort((x, y) => { const d = sub(x.v, y.v).n; return d < 0n ? -1 : d > 0n ? 1 : 0; });
  for (let i = 1; i < numbers.length; i++) {
    const low = numbers[i - 1], high = numbers[i];
    const same = isZero(sub(high.v, low.v));
    graph.edges[high.id].push([low.id, same ? 0 : 1]);
    if (same) graph.edges[low.id].push([high.id, 0]);
  }
  return graph;
}

const contradiction = (graph) => graph.edges.some((list, from) => list.some(([to, strict]) => strict && graph.path(to, from)));
const describe = (graph, trail) => trail.map(([a, b, strict]) => `${graph.names[a]} ${strict ? ">" : "≥"} ${graph.names[b]}`);

function answerComparison(relations, question) {
  const best = question.match(new RegExp(`^(?:who|which|what)(?:'s| is)(?: the)? (${Object.keys(superlatives).join("|")})(?: one| person| number)?$`, "i"));
  const premises = relations.map((r) => `${r.from} ${r.equal ? "=" : r.strict ? ">" : "≥"} ${r.to}${r.dim === "value" ? "" : ` (${r.dim})`}`);
  const result = (answer, reply, proof) => ({ kind: "comparison", answer, reply, premises, proof });
  const conflict = () => result("contradiction", "Those statements contradict each other, so I can't draw a conclusion from them.", ["A strict comparison loops back on itself."]);

  if (best) {
    const [dim, direction] = superlatives[best[1].toLowerCase()];
    const graph = comparisonGraph(relations, dim, []);
    if (!graph.names.length) return null;
    if (contradiction(graph)) return conflict();
    const winner = graph.names.findIndex((_, i) => graph.names.every((__, j) => i === j || (direction > 0 ? graph.path(i, j, true) : graph.path(j, i, true))));
    if (winner < 0) return result("unknown", `That can't be determined: no one is proven to be the ${best[1].toLowerCase()}.`, ["No node has a strict path to all the others."]);
    const proof = graph.names.flatMap((_, j) => j === winner ? [] : [describe(graph, direction > 0 ? graph.path(winner, j, true) : graph.path(j, winner, true)).join(", ")]);
    return result(graph.names[winner], `${graph.names[winner]} is the ${best[1].toLowerCase()}.\nBecause: ${proof.join("; ")}.`, proof);
  }

  const asked = question.replace(/^(?:is it true that|does it follow that|can we conclude(?: that)?)\s+/i, "")
    .replace(/^(is|are)\s+(.+?)\s+((?:(?:greater|bigger|larger|more|less|smaller|fewer|taller|longer|shorter|older|younger|faster|slower|heavier|lighter|richer|poorer|stronger|weaker)\s+than|equal to|the same as|>=|<=|>|<|=)\s*.+)$/i, (_, verb, left, rest) => /^[<>=]/.test(rest) ? `${left} ${rest}` : `${left} ${verb} ${rest}`);
  const query = parseRelations(asked);
  if (!query || query.length !== 1) return null;
  const q = query[0];
  const graph = comparisonGraph(relations, q.dim, [q.from, q.to]);
  if (contradiction(graph)) return conflict();
  const a = graph.id(q.from), b = graph.id(q.to);
  let yes, no;
  if (q.equal) {
    const forward = graph.path(a, b), back = graph.path(b, a);
    yes = forward && back ? [...forward, ...back] : null;
    no = graph.path(a, b, true) || graph.path(b, a, true);
  } else {
    yes = graph.path(a, b, q.strict);
    no = graph.path(b, a, !q.strict);
  }
  if (yes) { const proof = describe(graph, yes); return result("yes", `Yes.\nProof: ${proof.join(", ") || "both sides are the same"}.`, proof); }
  if (no) { const proof = describe(graph, no); return result("no", `No.\nProof: ${proof.join(", ")}.`, proof); }
  return result("unknown", "That can't be determined from the statements given: nothing connects them strongly enough.", ["No proving or disproving path exists."]);
}

function answerImplication(rules, facts, question) {
  const graph = makeGraph();
  const key = (l) => `${l.negated ? "¬" : ""}${l.atom}`;
  const flip = (l) => ({ atom: l.atom, negated: !l.negated });
  for (const [p, q] of rules) {
    graph.edges[graph.id(key(p))].push([graph.id(key(q)), 0]);
    graph.edges[graph.id(key(flip(q)))].push([graph.id(key(flip(p))), 0]); // contrapositive
  }
  for (const fact of facts) graph.id(key(fact));

  // Turn the question back into a statement and match it against a known atom.
  const known = new Set([...rules.flat(), ...facts].map((l) => l.atom));
  let body = question.replace(/^(?:is it true that|does it follow that|can we conclude(?: that)?|therefore|so)\s+/i, "").replace(/\s+true$/i, "");
  const forms = [body];
  const bare = body.match(/^is\s+(.+)$/i);
  if (bare) forms.push(bare[1]); // "is R true?"
  const aux = body.match(/^(is|are|was|were|will|can|would|must|does|do)\s+(.+)$/i);
  if (aux) {
    const rest = aux[2].split(/\s+/);
    if (/^do(?:es)?$/i.test(aux[1])) forms.push(rest.join(" "), `${rest.join(" ")}s`);
    else for (let i = 1; i <= rest.length; i++) forms.push([...rest.slice(0, i), aux[1], ...rest.slice(i)].join(" "));
  }
  const goal = forms.map(literal).find((l) => l && known.has(l.atom));
  if (!goal) return null;

  const premises = [...rules.map(([p, q]) => `if ${key(p)} then ${key(q)}`), ...facts.map(key)];
  const prove = (target) => {
    const to = graph.id(key(target));
    for (const fact of facts) {
      const trail = graph.path(graph.id(key(fact)), to);
      if (trail) return [`Given: ${key(fact)}`, ...trail.map(([a, b]) => `${graph.names[a]} → ${graph.names[b]}`)];
    }
    return null;
  };
  const yes = prove(goal), no = prove(flip(goal));
  const answer = yes && no ? "contradiction" : yes ? "yes" : no ? "no" : "unknown";
  const proof = yes && no ? ["Both the statement and its opposite follow."] : yes || no || ["No chain from a given fact reaches it."];
  const lead = { yes: "Yes, that follows.", no: "No, the opposite follows.", unknown: "That doesn't follow from what was given (it could be either way).", contradiction: "Those statements contradict each other." }[answer];
  return { kind: "logic", answer, reply: `${lead}\n${proof.join("\n")}`, premises, proof };
}

function solveLogic(text) {
  if (text.length > 4000 || !text.includes("?")) return null;
  const source = text.replace(/≥/g, ">=").replace(/≤/g, "<=").replace(/\s*(?:->|→|=>)\s*/g, " implies ").replace(/’/g, "'");
  const sentences = (source.match(/(?:[^.?!;\n]|\.(?=\d))+\??/g) || []).map((s) => s.trim()).filter(Boolean);
  const questions = sentences.filter((s) => s.endsWith("?"));
  if (questions.length !== 1 || sentences.length > 64 || !sentences.at(-1).endsWith("?")) return null;

  const relations = [], rules = [], facts = [];
  const ambiguous = /,|\b(?:and|or)\b/i;
  const addRule = (p, q) => {
    if (ambiguous.test(p) || ambiguous.test(q) || parseRelations(p) || parseRelations(q)) return false;
    const a = literal(p), b = literal(q);
    if (!a || !b) return false;
    rules.push([a, b]);
    return true;
  };
  const addPremise = (sentence, hypothetical) => {
    const s = sentence.replace(/^(?:(?:given(?: that)?|suppose(?: that)?|assume(?: that)?|and|also|now)\s+)+/i, "").trim();
    let m = s.match(/^if\s+(.+?)[,\s]+then\s+(.+)$/i) || (!hypothetical && s.match(/^if\s+([^,]+),\s*(.+)$/i)) || s.match(/^(.+?)\s+implies\s+(.+)$/i);
    if (m) return addRule(m[1], m[2]);
    const clauses = s.replace(/^if\s+/i, "").split(/,(?!\d)|\band\b/i).map((c) => c.trim()).filter(Boolean);
    for (const clause of clauses) {
      const found = parseRelations(clause);
      if (found) { relations.push(...found); continue; }
      if (/\bor\b|[<>=]/i.test(clause)) return false;
      const fact = literal(clause.replace(/^if\s+/i, ""));
      if (!fact) return false;
      facts.push(fact);
    }
    return true;
  };

  let question = questions[0].slice(0, -1).trim();
  const split = question.match(/^(.+?)(?:,\s*(?:then\s+)?|\s+then\s+)((?:is|are|does|do|can|will|would|must|who|what|which)\b.+)$/i);
  const statements = sentences.slice(0, -1).flatMap((s) => s.split(/,\s*(?=if\b)/i));
  for (const sentence of statements) if (!addPremise(sentence, false)) return null;
  if (split) { if (!addPremise(split[1], true)) return null; question = split[2]; }
  question = question.replace(/^(?:so|then|therefore|and|now)[,\s]+/i, "");

  if (relations.length && !rules.length && !facts.length) return answerComparison(relations, question);
  if (rules.length && !relations.length) return answerImplication(rules, facts, question);
  return null;
}

export function solveSymbolic(text) {
  try { return solveMath(String(text)) || solveLogic(String(text)); }
  catch { return null; }
}

// ---------- Worker entry: same work/sleep duty cycle as before ----------
if (parentPort) parentPort.on("message", async (m) => {
  if (m.type !== "job") return;
  const t0 = performance.now();
  const result = solveSymbolic(m.text);
  const busy = performance.now() - t0;
  const rest = busy * (1 - m.duty) / m.duty; // duty cycle = work / (work + sleep)
  await new Promise((r) => setTimeout(r, Math.min(Math.ceil(rest) + 1, 30000)));
  parentPort.postMessage({ id: m.id, result, busy });
});
