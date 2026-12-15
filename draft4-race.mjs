// draft4-race.mjs -- contended witness for the F-10 ownership claim of Tlsf.draft4.js (F-20).
//
// STATISTICAL tier: run ONCE per release, never inside draft4-check.mjs. Four pooled workers wait on
// a shared start gate, then all construct an allocator on the SAME fresh SharedArrayBuffer. Exactly
// one must win. Rounds alternate between the real module (A) and a must-fail control (B): a source
// mutant whose claim is a plain load-then-store.
//
// Verdict rule, fixed in advance:
//   A must have exactly one winner in EVERY round (any other round = FAIL, exit 1).
//   B must show >= MIN_CONTROL rounds with two or more winners; fewer means this host does not make
//   the workers collide, so a clean A proves nothing: INCONCLUSIVE, exit 2 (PENDING, not a pass).
// What a pass means: if the real claim raced as often as the control, the two rules together would
// pass with probability of at most about 2e-7 (worst case over all rates, rounds taken as
// independent). A rarer race could still hide; atomicity itself rests on the single
// Atomics.compareExchange.
//
// Usage: node draft4-race.mjs [rounds per side, default 3000]
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { availableParallelism, tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { Worker } from "node:worker_threads";

const WORKERS = 4;
const MIN_CONTROL = 20;
const STALL_MS = 20000;
const ROUNDS = process.argv[2] === undefined ? 3000 : Number(process.argv[2]);
if (!Number.isInteger(ROUNDS) || ROUNDS < MIN_CONTROL) {
    throw new RangeError("rounds must be an integer >= " + MIN_CONTROL);
}

const MOD_PATH = fileURLToPath(new URL("./Tlsf.draft4.js", import.meta.url));
const SRC = readFileSync(MOD_PATH, "utf8");
const CLAIM = "if (old === OWNER_TAG || Atomics.compareExchange(H, 0, old, OWNER_TAG) !== old) throwOwned();";
const RACY = "if (old === OWNER_TAG) throwOwned();\n        Atomics.store(H, 0, OWNER_TAG);";
if (SRC.split(CLAIM).length !== 2) throw new Error("control anchor must occur exactly once in Tlsf.draft4.js");
const DIR = mkdtempSync(join(tmpdir(), "tlsf4-race-"));
process.on("exit", () => rmSync(DIR, { recursive: true, force: true }));
const CONTROL_PATH = join(DIR, "control.mjs");
writeFileSync(CONTROL_PATH, SRC.replace(CLAIM, RACY));

// gate[0] = workers ready, gate[1] = go. Workers SPIN on the gate: a wait/notify wake-up would spread
// the starts further apart than the window under test.
const workerCode = `
const { parentPort, workerData } = require("node:worker_threads");
Promise.all(workerData.hrefs.map((h) => import(h))).then((mods) => {
    parentPort.on("message", ({ side, sab, gate }) => {
        const T = mods[side].TlsfDraft4;
        Atomics.add(gate, 0, 1);
        while (Atomics.load(gate, 1) === 0) { /* spin */ }
        let r;
        try { new T(sab); r = "won"; } catch (e) { r = String(e && e.message); }
        parentPort.postMessage(r);
    });
    parentPort.postMessage("ready");
});`;

const hrefs = [pathToFileURL(MOD_PATH).href, pathToFileURL(CONTROL_PATH).href];
const pool = [];
for (let i = 0; i < WORKERS; i++) pool.push(new Worker(workerCode, { eval: true, workerData: { hrefs } }));

// One reply from worker `w`; a crash, an early exit or a stall rejects (never counts as a refusal).
function reply(w) {
    return new Promise((resolve, reject) => {
        const done = (fn, v) => {
            clearTimeout(timer);
            w.off("message", onMsg); w.off("error", onErr); w.off("exit", onExit);
            fn(v);
        };
        const onMsg = (m) => done(resolve, m);
        const onErr = (e) => done(reject, e);
        const onExit = (c) => done(reject, new Error("worker exited early with code " + c));
        const timer = setTimeout(() => done(reject, new Error("worker stalled")), STALL_MS);
        w.on("message", onMsg); w.on("error", onErr); w.on("exit", onExit);
    });
}

async function round(side) {
    const sab = new SharedArrayBuffer(1024);
    const gate = new Int32Array(new SharedArrayBuffer(8));
    let aborted = null;
    const replies = Promise.all(pool.map(reply));
    // Yielding on the gate lets an early worker error/exit abort immediately (no 20 s spin or unhandled rejection).
    replies.catch((e) => { aborted = e; Atomics.store(gate, 1, 1); });
    for (const w of pool) w.postMessage({ side, sab, gate });
    const deadline = Date.now() + STALL_MS;
    while (Atomics.load(gate, 0) < WORKERS) {
        if (aborted !== null) throw aborted;
        if (Date.now() > deadline) {
            Atomics.store(gate, 1, 1);
            throw new Error("workers did not reach the start gate");
        }
        await new Promise((r) => setImmediate(r));
    }
    Atomics.store(gate, 1, 1);
    const rs = await replies;
    const won = rs.filter((r) => r === "won").length;
    const refused = rs.filter((r) => r.includes("already owned")).length;
    if (won + refused !== WORKERS) throw new Error("unexpected worker reply: " + rs.join(" | "));
    return won;
}

const bad = [0, 0];      // real: rounds without exactly one winner; control: rounds with two or more
const maxWon = [0, 0];
try {
    for (const r of await Promise.all(pool.map(reply))) if (r !== "ready") throw new Error("bad hello: " + r);
    for (let k = 0; k < ROUNDS; k++) {
        for (const side of (k & 1) === 0 ? [0, 1] : [1, 0]) {
            const won = await round(side);
            if (side === 0 ? won !== 1 : won >= 2) bad[side]++;
            if (won > maxWon[side]) maxWon[side] = won;
        }
    }
} finally {
    for (const w of pool) w.terminate();
}

console.log(
    "draft4-race: " + ROUNDS + " rounds per side, " + WORKERS + " workers, " + availableParallelism() +
    " cores, node " + process.version + "\n" +
    "  real:    " + bad[0] + " rounds without exactly one winner (max winners " + maxWon[0] + ")\n" +
    "  control: " + bad[1] + " rounds with two or more winners (max winners " + maxWon[1] + "), need >= " +
    MIN_CONTROL
);
if (bad[0] > 0) {
    console.log("draft4-race: FAILED");
    process.exitCode = 1;
} else if (bad[1] < MIN_CONTROL) {
    console.log("draft4-race: INCONCLUSIVE (the control did not collide often enough on this host)");
    process.exitCode = 2;
} else {
    console.log("draft4-race: ok");
}
