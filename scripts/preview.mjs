import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const PORT = 4000;
const TYPES = { svg: "image/svg+xml", webp: "image/webp" };
const FENCE = /```\w*\n([\s\S]*?)```/g;
const LINK = /\[([^\]]+)\]\(([^)]+)\)/g;

const toHtml = (markdown) =>
  markdown
    .replaceAll("\r\n", "\n")
    .replace(FENCE, "<pre>$1</pre>")
    .replace(LINK, '<a href="$2">$1</a>')
    .split("\n\n")
    .map((block) => `<p>${block}</p>`)
    .join("");

const page = (body) => `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Profile preview</title>
<style>
:root{color-scheme:light dark}
body{margin:0;padding:24px;background:light-dark(#fff,#0d1117);color:light-dark(#1f2328,#e6edf3);font:16px/1.5 system-ui,sans-serif}
main{max-width:846px;margin:auto;padding:24px;border:1px solid light-dark(#d1d9e0,#3d444d);border-radius:6px}
pre{padding:16px;overflow:auto;border-radius:6px;background:light-dark(#f6f8fa,#151b23);font-size:13px}
a{color:light-dark(#0969da,#4493f8)}
</style>
<main>${body}</main>
</html>`;

async function sendAsset(path, response) {
  const content = await readFile(new URL(`.${path}`, ROOT));
  response.writeHead(200, { "Content-Type": TYPES[path.split(".").at(-1)] });
  response.end(content);
}

async function handle(request, response) {
  const { pathname } = new URL(request.url, "http://localhost");
  if (/^\/assets\/[\w-]+\.(svg|webp)$/.test(pathname)) return sendAsset(pathname, response);
  if (pathname !== "/") return response.writeHead(404).end();
  const markdown = await readFile(new URL("README.md", ROOT), "utf8");
  response.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
  response.end(page(toHtml(markdown)));
}

createServer(handle).listen(PORT, "127.0.0.1", () => console.log(`http://localhost:${PORT}`));
