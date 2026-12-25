import { readFile, writeFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const WIDTH = 1000;
const MARGIN = 40;
const FONT_SIZE = 15;
const CHARACTER_WIDTH = FONT_SIZE * 0.6;
const LINE_HEIGHT = 30;
const FIRST_LINE = 108;
const BACKGROUND = "#070405";
const CHARACTER_MS = 35;

const read = (path, encoding) => readFile(new URL(path, ROOT), encoding);
const escape = (value) => value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

function renderLine(line, index, delay) {
  const y = FIRST_LINE + index * LINE_HEIGHT;
  const width = Math.ceil(line.length * CHARACTER_WIDTH) + 4;
  const x = MARGIN + 2 * CHARACTER_WIDTH;
  const timing = `animation:type ${line.length * CHARACTER_MS}ms steps(${line.length}) ${delay}ms forwards`;
  return `<text class="prompt" x="${MARGIN}" y="${y}">&gt;</text><text class="line" x="${x}" y="${y}">${escape(line)}</text>
<rect class="cover" x="${x}" y="${y - 16}" width="${width}" height="23" style="--width:${width}px;${timing}"/>`;
}

function renderLines(lines) {
  return lines.reduce(
    ({ markup, delay }, line, index) => ({
      markup: markup + renderLine(line, index, delay),
      delay: delay + line.length * CHARACTER_MS,
    }),
    { markup: "", delay: 300 },
  ).markup;
}

function renderSvg({ accent, now }, font) {
  const cursorY = FIRST_LINE + now.length * LINE_HEIGHT;
  const height = cursorY + 28;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${height}" width="${WIDTH}" height="${height}" role="img" aria-label="${escape(now.join(". "))}">
<style>
@font-face{font-family:Mono;src:url(data:font/woff2;base64,${font}) format("woff2")}
text{font-family:Mono,ui-monospace,Consolas,monospace}
.command{fill:#80747a;font-size:10px;letter-spacing:.14em}
.line{fill:#e4dcde;font-size:${FONT_SIZE}px}
.prompt,.cursor{fill:${accent};font-size:${FONT_SIZE}px}
.cover{fill:${BACKGROUND}}
.cursor{animation:blink 1s steps(1) infinite}
.rule{stroke:#fff;stroke-opacity:.09}
@keyframes type{to{transform:translateX(var(--width))}}
@keyframes blink{50%{opacity:0}}
@media (prefers-reduced-motion:reduce){.cover{display:none}.cursor{animation:none}}
</style>
<rect width="${WIDTH}" height="${height}" rx="6" fill="${BACKGROUND}"/>
<circle cx="${MARGIN + 4}" cy="31" r="3.5" fill="${accent}"/>
<text class="command" x="${MARGIN + 16}" y="34.5">$ CAT NOW</text>
<path class="rule" d="M${MARGIN} 62h${WIDTH - MARGIN * 2}"/>
${renderLines(now)}
<text class="prompt" x="${MARGIN}" y="${cursorY}">&gt;</text><text class="cursor" x="${MARGIN + 2 * CHARACTER_WIDTH}" y="${cursorY}">_</text>
</svg>
`;
}

const config = JSON.parse(await read("profile.config.json", "utf8"));
const font = await read("assets/mono.woff2", "base64");
await writeFile(new URL("assets/now.svg", ROOT), renderSvg(config, font));
