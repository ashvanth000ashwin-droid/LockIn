import { createServer } from "node:http";
import { createReadStream } from "node:fs";
import { stat } from "node:fs/promises";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const publicRoot = fileURLToPath(new URL("../public/", import.meta.url));
const types = { ".css": "text/css", ".mjs": "text/javascript", ".svg": "image/svg+xml", ".woff2": "font/woff2" };
const port = Number(process.env.PORT ?? 3000);
const shell = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LockIn · Placement Planner</title><link rel="stylesheet" href="/lockin/app.css"><link rel="icon" href="/lockin/icon.svg"></head><body><div id="app" data-preview="true"><div class="boot">Loading LockIn…</div></div><script type="module" src="/lockin/app.mjs"></script></body></html>';
createServer(async (request, response) => {
  const path = new URL(request.url, "http://localhost").pathname;
  response.setHeader("Cache-Control", "no-store");
  if (path === "/") {
    response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" }).end(shell);
    return;
  }
  const target = resolve(join(publicRoot, path));
  const type = types[path.slice(path.lastIndexOf("."))];
  if (!target.startsWith(resolve(publicRoot) + sep) || !type || !(await stat(target).catch(() => null))?.isFile()) {
    response.writeHead(404).end("Not found");
    return;
  }
  response.writeHead(200, { "Content-Type": type + "; charset=utf-8" });
  createReadStream(target).pipe(response);
}).listen(port, "127.0.0.1", () => console.log("LockIn local preview at http://127.0.0.1:" + port));

