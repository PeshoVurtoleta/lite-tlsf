// The typings row. MIT (c) Zahary Shinikchiev
import { test } from "node:test";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { must } from "./lib/walk.mjs";

test("D09 the typings: right uses compile, each wrong use alone fails on its own line", () => {
    const env = { ...process.env };
    delete env.NODE_OPTIONS;
    const run = spawnSync(process.execPath, [fileURLToPath(new URL("./types/check.mjs", import.meta.url))],
        { env, encoding: "utf8" });
    const said = run.stdout + run.stderr;
    must(run.status === 0, "D09", "check.mjs ended with status " + run.status + ", wanted 0\n" + said);
});
