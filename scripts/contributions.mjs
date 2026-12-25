import { readFile, writeFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const WIDTH = 1000;
const HEIGHT = 340;
const MARGIN = 40;
const LABEL_WIDTH = 36;
const COLUMNS = 54;
const CELL = (WIDTH - MARGIN * 2 - LABEL_WIDTH) / COLUMNS;
const GRID_TOP = 172;
const DAY_MS = 86_400_000;
const MARKS = ["shuriken", "cloud"];
const MARK_SIZE = 15;
const COUNT_STEPS = 24;
const COUNT_STEP_MS = 70;

const read = (path, encoding) => readFile(new URL(path, ROOT), encoding);
const iso = (date) => date.toISOString().slice(0, 10);
const monthName = (date) => date.toLocaleString("en", { month: "short", timeZone: "UTC" }).toLowerCase();
const text = (className, x, y, content, extra = "") =>
  `<text class="${className}" x="${x.toFixed(1)}" y="${y.toFixed(1)}"${extra}>${content}</text>`;

async function fetchCalendar(user, year, token) {
  const query = `query($user: String!, $from: DateTime!, $to: DateTime!) {
    user(login: $user) {
      contributionsCollection(from: $from, to: $to) {
        contributionCalendar { totalContributions weeks { contributionDays { date contributionCount } } }
      }
    }
  }`;
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: { Authorization: `bearer ${token}`, "User-Agent": "profile-readme" },
    body: JSON.stringify({ query, variables: { user, from: `${year}-01-01T00:00:00Z`, to: `${year}-12-31T23:59:59Z` } }),
  });
  const body = await response.json();
  if (!response.ok || body.errors) throw new Error(JSON.stringify(body.errors ?? body));
  const calendar = body.data.user.contributionsCollection.contributionCalendar;
  const entries = calendar.weeks.flatMap((week) => week.contributionDays.map((day) => [day.date, day.contributionCount]));
  return { total: calendar.totalContributions, counts: new Map(entries) };
}

async function readBitbucket(year) {
  const content = await read("assets/bitbucket.json", "utf8").catch((error) => {
    if (error.code === "ENOENT") return "{}";
    throw error;
  });
  return Object.entries(JSON.parse(content)).filter(([day]) => day.startsWith(`${year}-`));
}

function merge(calendar, entries) {
  const counts = new Map(calendar.counts);
  entries.forEach(([day, count]) => counts.set(day, (counts.get(day) ?? 0) + count));
  return { total: entries.reduce((sum, [, count]) => sum + count, calendar.total), counts };
}

function buildDays(year, counts, today) {
  const start = Date.UTC(year, 0, 1);
  const offset = new Date(start).getUTCDay();
  const length = (Date.UTC(year + 1, 0, 1) - start) / DAY_MS;
  return Array.from({ length }, (_, index) => {
    const date = new Date(start + index * DAY_MS);
    const key = iso(date);
    return {
      date,
      week: Math.floor((index + offset) / 7),
      weekday: date.getUTCDay(),
      count: counts.get(key) ?? 0,
      future: key > today,
    };
  });
}

function longestStreak(days) {
  let current = 0;
  return days.reduce((longest, day) => {
    current = day.count ? current + 1 : 0;
    return Math.max(longest, current);
  }, 0);
}

function levelFor(days) {
  const sorted = days.map((day) => day.count).filter(Boolean).sort((a, b) => a - b);
  const cuts = [0.25, 0.5, 0.75].map((ratio) => sorted[Math.floor(ratio * (sorted.length - 1))] ?? 1);
  return (count) => (count ? 1 + cuts.filter((cut) => count > cut).length : 0);
}

function renderCount(x, y, total) {
  const steps = Array.from({ length: COUNT_STEPS }, (_, index) => {
    const progress = (index + 1) / COUNT_STEPS;
    const number = Math.round(total * (1 - (1 - progress) ** 2)).toLocaleString("en-US").replaceAll(",", " ");
    const kind = progress === 1 ? "value last" : "value tick";
    return text(kind, x, y, number, ` style="animation-delay:${index * COUNT_STEP_MS}ms"`);
  });
  return steps.join("");
}

function renderValue(x, y, value) {
  if (typeof value === "number") return renderCount(x, y, value);
  return text("value", x, y, value);
}

function renderTiles(total, past) {
  const best = past.reduce((top, day) => (day.count > top.count ? day : top));
  const tiles = [
    [total, "CONTRIBUTIONS"],
    [past.filter((day) => day.count).length, "ACTIVE DAYS"],
    [longestStreak(past), "LONGEST STREAK · DAYS"],
    [`${monthName(best.date)} ${best.date.getUTCDate()}`, `BEST DAY · ${best.count}`],
  ];
  const span = (WIDTH - MARGIN * 2) / tiles.length;
  return tiles
    .map(([value, label], index) => {
      const x = MARGIN + index * span;
      return `<path class="rule" d="M${x} 60h${span - 24}"/>${renderValue(x, 104, value)}${text("label", x, 126, label)}`;
    })
    .join("");
}

function renderMark(className, x, y, filled, glyph, extra = "") {
  if (!MARKS.includes(glyph)) return text(className, x, y, filled ? "1" : "0", extra);
  const half = MARK_SIZE / 2;
  const box = `x="${-half}" y="${-half}" width="${MARK_SIZE}" height="${MARK_SIZE}"`;
  const shape = filled ? `<rect ${box} mask="url(#mark)"/>` : '<circle r="1.6"/>';
  return `<g transform="translate(${x.toFixed(1)} ${(y - 4).toFixed(1)})"><g class="${className}"${extra}>${shape}</g></g>`;
}

function renderDay(day, level, glyph) {
  const x = MARGIN + LABEL_WIDTH + (day.week + 0.5) * CELL;
  const y = GRID_TOP + (day.weekday + 0.75) * CELL;
  const delay = ` style="animation-delay:${day.week * 25}ms"`;
  if (day.future) return text("bit future", x, y, "·", delay);
  return renderMark(`bit l${level(day.count)}`, x, y, day.count > 0, glyph, delay);
}

function renderAxes(days) {
  const months = days
    .filter((day) => day.date.getUTCDate() === 1)
    .map((day) => text("label", MARGIN + LABEL_WIDTH + day.week * CELL, GRID_TOP - 10, monthName(day.date)));
  const weekdays = ["mon", "wed", "fri"].map((name, index) =>
    text("label", MARGIN, GRID_TOP + (index * 2 + 1.75) * CELL, name),
  );
  return [...months, ...weekdays].join("");
}

function renderStyle(config, font) {
  return `<style>
@font-face{font-family:Mono;src:url(data:font/woff2;base64,${font}) format("woff2")}
text{font-family:Mono,ui-monospace,Consolas,monospace}
.rule{stroke:#fff;stroke-opacity:.09}
.title,.label,.foot{fill:#80747a;font-size:10px;letter-spacing:.14em}
.foot{letter-spacing:0;font-size:10.5px}
.value{fill:#e4dcde;font-size:33px}
.bit{font-size:12px;text-anchor:middle;animation:in .7s ease-out backwards}
.future{fill:#241c1f}
.l0{fill:#3a2e32}
.l1{fill:${config.accent};fill-opacity:.42}
.l2{fill:${config.accent};fill-opacity:.7}
.l3{fill:${config.accent}}
.l4{fill:${config.highlight}}
@keyframes in{from{opacity:0}40%{opacity:1;fill:#fff}}
.bit rect{animation:float 2.6s ease-in-out infinite}
@keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-3px)}}
.tick{opacity:0;animation:show ${COUNT_STEP_MS}ms linear}
.last{opacity:0;animation:show 1ms linear forwards}
@keyframes show{from,to{opacity:1}}
@media (prefers-reduced-motion:reduce){.bit,.bit rect{animation:none}.last{animation:none;opacity:1}}
</style>`;
}

function renderMask(image) {
  if (!image) return "";
  const half = MARK_SIZE / 2;
  return `<defs><mask id="mark" maskUnits="userSpaceOnUse" x="${-half}" y="${-half}" width="${MARK_SIZE}" height="${MARK_SIZE}"><image href="data:image/png;base64,${image}" x="${-half}" y="${-half}" width="${MARK_SIZE}" height="${MARK_SIZE}"/></mask></defs>`;
}

function renderSvg({ config, year, total, days, font, glyph, mark }) {
  const past = days.filter((day) => !day.future);
  const level = levelFor(past);
  const legend = [0, 1, 2, 3, 4].map((step) => renderMark(`l${step}`, WIDTH - MARGIN - 98 + step * 13, 318, step > 0, glyph));
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${WIDTH} ${HEIGHT}" width="${WIDTH}" height="${HEIGHT}" role="img" aria-label="${total} contributions in ${year}">
${renderStyle(config, font)}
${renderMask(mark)}
<rect width="${WIDTH}" height="${HEIGHT}" rx="6" fill="#070405"/>
<circle cx="${MARGIN + 4}" cy="31" r="3.5" fill="${config.accent}"/>
${text("title", MARGIN + 16, 34.5, `${year} · COMMIT STREAM`)}
${renderTiles(total, past)}
${renderAxes(days)}
${days.map((day) => renderDay(day, level, glyph)).join("")}
${text("foot", MARGIN, 318, `&gt; each mark is a day · ${MARKS.includes(glyph) ? glyph : "1"} means something moved forward`)}
${text("foot", WIDTH - MARGIN - 136, 318, "less")}${legend.join("")}${text("foot", WIDTH - MARGIN - 28, 318, "more")}
</svg>
`;
}

async function main() {
  const token = process.env.GITHUB_TOKEN ?? process.env.GH_TOKEN;
  if (!token) throw new Error("Set GITHUB_TOKEN or GH_TOKEN");
  const config = JSON.parse(await read("profile.config.json", "utf8"));
  const today = iso(new Date());
  const year = Number(today.slice(0, 4));
  const calendar = await fetchCalendar(config.user, year, token);
  if (!calendar.total) return console.log("No contributions visible, keeping the current file");
  const bitbucket = await readBitbucket(year);
  const { total, counts } = merge(calendar, bitbucket);
  const days = buildDays(year, counts, today);
  const font = await read("assets/mono.woff2", "base64");
  const glyph = config.panelGlyph;
  const mark = MARKS.includes(glyph) ? await read(`assets/${glyph}-mark.png`, "base64") : null;
  await writeFile(new URL("assets/contributions.svg", ROOT), renderSvg({ config, year, total, days, font, glyph, mark }));
  console.log(`${total} contributions in ${year}`);
}

await main();
