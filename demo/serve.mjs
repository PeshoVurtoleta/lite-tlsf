/**
 * serve.mjs -- shows the demo: `node demo/serve.mjs [port]`, then open the printed address. Repo-only.
 * Serves exactly the files of FILES, on 127.0.0.1 only; every other path is 404.
 * MIT (c) Zahary Shinikchiev
 */
import http from "node:http";
import { existsSync, realpathSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const ROOT = new URL("../", import.meta.url);
export const HOST = "127.0.0.1";
export const DEFAULT_PORT = 8031;
export const START = "/demo/lesson.html";
export const FILES = Object.freeze([
    START, "/demo/lesson-page.mjs", "/demo/lesson.mjs", "/demo/decoder.mjs", "/demo/snapshot.mjs",
    "/demo/renderers.mjs", "/demo/first-fit.mjs", "/demo/meshes.mjs", "/demo/kernels.mjs",
    "/demo/half-fit.mjs", "/demo/fill.mjs", "/demo/break-it.mjs", "/demo/pair.mjs", "/demo/fills.json",
    "/demo/index.html", "/demo/lab-page.mjs", "/demo/lab.mjs",
    "/Tlsf.js", "/benchmark/Foils.mjs", "/benchmark/Oracle.mjs",
]);

const TYPES = { ".html": "text/html", ".mjs": "text/javascript", ".js": "text/javascript",
    ".json": "application/json" };

export async function handle(req, res) {
    const head = { "content-type": "text/plain; charset=utf-8", "cache-control": "no-store",
        "x-content-type-options": "nosniff" };
    const path = String(req.url).split(/[?#]/, 1)[0];
    if (req.method !== "GET" && req.method !== "HEAD") {
        res.writeHead(405, { ...head, allow: "GET, HEAD" }).end("405");
    } else if (path === "/") {
        res.writeHead(302, { ...head, location: START }).end();
    } else if (!FILES.includes(path)) { // compared as sent: nothing is decoded or resolved
        res.writeHead(404, head).end("404");
    } else {
        try {
            const body = await readFile(new URL("." + path, ROOT));
            head["content-type"] = TYPES[path.slice(path.lastIndexOf("."))] + "; charset=utf-8";
            res.writeHead(200, head).end(req.method === "HEAD" ? undefined : body);
        } catch (e) {
            res.writeHead(500, head).end("500 " + String(e && e.code));
        }
    }
}

/** Was this file started, and not imported? The path may lead through a link; under --eval it can be anything. */
function isMain(path) {
    return path !== undefined && existsSync(path)
        && realpathSync(path) === realpathSync(fileURLToPath(import.meta.url));
}
if (isMain(process.argv[1])) {
    const port = process.argv[2] === undefined ? DEFAULT_PORT : Number(process.argv[2]);
    if (!Number.isInteger(port) || port < 1 || port > 65535) {
        console.error("serve.mjs: bad port");
        process.exit(2);
    }
    http.createServer(handle).listen(port, HOST, () => console.log("http://" + HOST + ":" + port + "/"));
}
