// D11: lite-utils' import-audit on one module. It knows node 24, 26 and 27 only, so node 22 is skipped by name.
// Every other major is left to the tool, which refuses it. MIT (c) Zahary Shinikchiev.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const target = process.argv[2];
if (!target) {
  console.error("D11: no module named; usage: node scripts/import-audit.mjs <module>");
  process.exit(2);
}
if (process.versions.node.split(".")[0] === "22") {
  console.log("D11: SKIP on node 22 (import-audit knows node 24, 26 and 27 only)");
  process.exit(0);
}
const bin = fileURLToPath(new URL("../node_modules/.bin/import-audit", import.meta.url));
const run = spawnSync(bin, ["--node", process.execPath, target], { stdio: "inherit" });
if (run.error) console.error("D11: import-audit did not start: " + run.error.message);
process.exit(run.status === null ? 2 : run.status);
