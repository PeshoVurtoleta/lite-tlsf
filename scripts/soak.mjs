#!/usr/bin/env node
// node scripts/soak.mjs      TLSF_SEED=<1 .. 2147483646>, TLSF_OPS=<calls, default 1000000>
// Long random work against the shadow model of test/lib/fuzz.mjs: 6 of 10 calls on one instance that lives through the
// whole run, 3 on instances that grow, 1 on instances whose nodes wear out after a few lives (a variant of the build).
// Exit 1 on the first finding, with the seed to replay it. Nothing is timed.
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { SEED, SEED_LINE, fuzz, happened, seedOf, tally } from "../test/lib/fuzz.mjs";
import { handleBits, variant } from "../test/lib/make.mjs";
import { RangeAllocator } from "../test/lib/subject.mjs";

const asked = process.env.TLSF_OPS ?? "1000000", OPS = Number(asked);
if (!/^[1-9][0-9]*$/.test(asked) || OPS < 100000 || OPS > 1e12) {
    throw new Error("TLSF_OPS must be a whole number from 100000 on, got '" + asked + "'");
}
console.log(SEED_LINE + " TLSF_OPS=" + OPS);

const BITS = 14, LIMIT = 200; // 9 bits for the node, so 31 handles per node
const { RangeAllocator: ShortLived } = await variant([handleBits(BITS, LIMIT)], "short lives");
/** Instances one after the other until `ops` calls are made. */
function lane(name, ops, Cls, options) {
    const sum = {};
    let i = 0;
    for (let left = ops; left > 0; i++) {
        const o = options(i), rounds = Math.min(left, o.rounds);
        tally(sum, fuzz(Cls, "soak", { seed: seedOf(i), ...o, rounds }));
        left -= rounds;
    }
    console.log(name + ": " + i + " instances, " + JSON.stringify(sum));
    if (sum.rounds !== ops) throw new Error(name + ": " + sum.rounds + " calls, want " + ops);
    return sum;
}
const used = ["allocs", "aligned", "gaps", "frees", "stale", "staleNodeLive", "walks"];
try {
    const share = Math.floor(OPS / 10);
    const one = lane("one instance", OPS - 4 * share, RangeAllocator, () => ({ rounds: Infinity, start: 2 ** 20,
        limit: 2047, walkEvery: 1024 }));
    happened("soak", one, used);
    const grown = lane("growing", 3 * share, RangeAllocator, (i) => ({ rounds: 20000, start: i % 2 === 0 ? 2 ** 14 : 0,
        max: 2 ** 18, limit: i % 2 === 0 ? 2047 : 100, walkEvery: 256, grow: 0.004, reset: 0.0005 }));
    happened("soak", grown, [...used, "grows", "refusedGrows", "resets"]);
    const worn = lane("short lives", share, ShortLived, () => ({ rounds: 20000, start: 4096, small: true,
        limit: LIMIT, bits: BITS, walkEvery: 64, reset: 0.0005 }));
    happened("soak", worn, [...used, "worn", "noBlocks"]);
    console.log("soak: " + (one.rounds + grown.rounds + worn.rounds) + " calls, TLSF_SEED=" + SEED + " -> ok");
} catch (err) {
    console.error(err?.name === "Found" ? err.message : err);
    console.error("soak: NOT OK, replay with TLSF_SEED=" + SEED + " TLSF_OPS=" + OPS + " npm run soak");
    process.exitCode = 1;
}
