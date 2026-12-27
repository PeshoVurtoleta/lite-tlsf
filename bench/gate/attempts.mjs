// May this job of statistical.yml time row T01? Yes in the first attempt of a run. In a later one only if its own step
// T01 never started in any earlier attempt: a job that got no runner may be repeated, a measurement may not.
//
//   JOB=<name of the job> GH_TOKEN=<token, actions: read> node bench/gate/attempts.mjs   exit 0 yes, 1 no
//   node bench/gate/attempts.mjs --selftest                                              made-up answers, no network
//
// "Never started" is one of three things in GitHub's answer for a completed job: no runner and no step at all; no step
// T01 because GitHub's own first step, "Set up job", failed; or a step T01 that was skipped because an earlier step
// failed. Everything else is a no, an answer that cannot be read included. Seen so far: only the first (2026-12-27).
// MIT (c) Zahary Shinikchiev <shinikchiev@yahoo.com>
import { readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const STEP = "T01";

/** answers: what the API says about the jobs of attempt 1, 2, ... up to the one before this. */
export function decide(job, attempt, answers) {
    const no = (why) => ({ ok: false, why });
    if (typeof job !== "string" || job === "") return no("the name of the job is missing");
    if (!Number.isInteger(attempt) || attempt < 1) return no("the number of the attempt is missing");
    if (!Array.isArray(answers) || answers.length !== attempt - 1) return no("not every earlier attempt was read");
    for (let i = 0; i < answers.length; i++) {
        const at = "attempt " + (i + 1) + ": ", a = answers[i];
        if (!Array.isArray(a?.jobs) || a.total_count !== a.jobs.length) return no(at + "the list of jobs is not whole");
        const mine = a.jobs.filter((j) => j?.name === job);
        if (mine.length !== 1) return no(at + mine.length + " jobs of this name");
        const { status, runner_id: runner, steps } = mine[0];
        if (status !== "completed" || !Array.isArray(steps)) return no(at + "the job cannot be judged");
        if (steps.length === 0 && (runner === 0 || runner === null)) continue; // it never got a runner
        const t = steps.filter((s) => s?.name === STEP);
        if (t.length === 0 && steps.some((s) => s?.name === "Set up job" && s.conclusion === "failure")) continue;
        if (t.length !== 1) return no(at + "its steps do not show whether " + STEP + " started");
        if (t[0].status !== "completed" || t[0].conclusion !== "skipped") {
            return no(at + STEP + " started (" + t[0].conclusion + "); that answer stands");
        }
    }
    return { ok: true, why: attempt === 1 ? "first attempt" : STEP + " never started in an earlier attempt" };
}

async function read(attempt) {
    const { GITHUB_API_URL: api, GITHUB_REPOSITORY: repo, GITHUB_RUN_ID: run, GH_TOKEN: token } = process.env;
    const answers = [];
    for (let i = 1; i < attempt; i++) {
        const r = await fetch(api + "/repos/" + repo + "/actions/runs/" + run + "/attempts/" + i + "/jobs?per_page=100",
            { headers: { accept: "application/vnd.github+json", authorization: "Bearer " + token },
                signal: AbortSignal.timeout(30000) });
        if (r.status !== 200) throw new Error("attempt " + i + ": the API answered " + r.status);
        answers.push(await r.json());
    }
    return answers;
}

function selftest() {
    const J = "witness (macos-latest, node 24)";
    const job = (conclusion, t01, more = {}) => ({ name: J, status: "completed", conclusion, runner_id: 7, steps: [
        { name: "checkout", status: "completed", conclusion: "success" }, ...t01], ...more });
    const step = (conclusion, status = "completed") => [{ name: STEP, status, conclusion }];
    const other = { ...job("success", step("success")), name: "witness (ubuntu-latest, node 24)" };
    const answer = (...jobs) => ({ total_count: jobs.length + 1, jobs: [other, ...jobs] });
    const lost = answer(job("cancelled", [], { runner_id: 0, steps: [] }));
    const passed = answer(job("success", step("success"))), red = answer(job("failure", step("failure")));
    const setUp = (conclusion) => ({ steps: [{ name: "Set up job", status: "completed", conclusion }] });
    const skipped = answer(job("failure", step("skipped")));
    const cases = [
        ["no earlier attempt", true, 1, []],
        ["cancelled, no runner, no steps", true, 2, [lost]],
        ["twice without a runner", true, 3, [lost, lost]],
        ["an earlier step failed, T01 skipped", true, 2, [skipped]],
        ["no runner, given as null", true, 2, [answer(job("cancelled", [], { runner_id: null, steps: [] }))]],
        ["Set up job failed", true, 2, [answer(job("failure", [], setUp("failure")))]],
        ["Set up job passed, no T01", false, 2, [answer(job("failure", [], setUp("success")))]],
        ["T01 passed", false, 2, [passed]],
        ["T01 failed or had no verdict: both end the step red", false, 2, [red]],
        ["T01 red, then refused and skipped", false, 3, [red, skipped]],
        ["no runner, then T01 passed", false, 3, [lost, passed]],
        ["T01 cancelled on the way", false, 2, [answer(job("cancelled", step("cancelled")))]],
        ["T01 still open in a dead job", false, 2, [answer(job("failure", step(null, "in_progress")))]],
        ["a runner, but no steps", false, 2, [answer(job("cancelled", [], { steps: [] }))]],
        ["steps without T01", false, 2, [answer(job("failure", []))]],
        ["job not completed", false, 2, [answer(job(null, [], { status: "queued", runner_id: 0, steps: [] }))]],
        ["job not in the answer", false, 2, [answer()]],
        ["job there twice", false, 2, [answer(lost.jobs[1], lost.jobs[1])]],
        ["only the first page", false, 2, [{ ...lost, total_count: 101 }]],
        ["an error text instead of jobs", false, 2, [{ message: "Not Found" }]],
        ["null", false, 2, [null]],
        ["one attempt not read", false, 3, [lost]],
        ["no number of the attempt", false, NaN, []],
    ];
    for (const [name, want, attempt, answers] of cases) {
        const got = decide(J, attempt, answers);
        if (got.ok !== want) throw new Error("selftest, " + name + ": want " + want + ", got " + got.why);
        console.log((got.ok ? "run     " : "refuse  ") + name + " -> " + got.why);
    }
    // the names here and in the workflow have to be the same, or every repeat is refused
    const yml = readFileSync(new URL("../../.github/workflows/statistical.yml", import.meta.url), "utf8");
    const name = /^ {4}name: (witness .*)$/m.exec(yml)?.[1], env = /^ {10}JOB: (.*)$/m.exec(yml)?.[1];
    if (name === undefined || name !== env || yml.split("\n      - name: " + STEP + "\n").length !== 2) {
        throw new Error("selftest: statistical.yml names the job or the step in another way");
    }
    console.log("attempts selftest: " + cases.length + " of " + cases.length + " as expected");
}

async function main() {
    let r;
    try {
        const attempt = Number(process.env.GITHUB_RUN_ATTEMPT);
        r = decide(process.env.JOB, attempt, await read(attempt));
    } catch (e) { r = { ok: false, why: "the earlier attempts cannot be read: " + e.message }; }
    console.log((r.ok ? "" : "::error::T01 is not repeated. ") + r.why);
    process.exitCode = r.ok ? 0 : 1;
}

if (process.argv[1] !== undefined && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
    if (process.argv[2] === "--selftest") selftest();
    else await main();
}
