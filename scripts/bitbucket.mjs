import { readFile, writeFile } from "node:fs/promises";

const ROOT = new URL("../", import.meta.url);
const OUTPUT = new URL("assets/bitbucket.json", ROOT);
const API = "https://api.bitbucket.org/2.0";
const TIME_ZONE = "America/Sao_Paulo";
const REQUIRED = ["BITBUCKET_EMAIL", "BITBUCKET_TOKEN", "BITBUCKET_WORKSPACES"];

const toDay = (date) => new Date(date).toLocaleDateString("en-CA", { timeZone: TIME_ZONE });

function readSettings() {
  const missing = REQUIRED.filter((name) => !process.env[name]);
  if (missing.length) throw new Error(`Missing variables: ${missing.join(", ")}`);
  const [email, token, workspaces] = REQUIRED.map((name) => process.env[name].trim());
  return {
    authorization: `Basic ${Buffer.from(`${email}:${token}`).toString("base64")}`,
    workspaces: workspaces.split(",").map((workspace) => workspace.trim()).filter(Boolean),
  };
}

async function request(url, authorization) {
  const response = await fetch(url, { headers: { Authorization: authorization, Accept: "application/json" } });
  if (!response.ok) throw new Error(`Bitbucket answered ${response.status}`);
  return response.json();
}

async function* readPages(url, authorization) {
  let next = url;
  while (next) {
    const page = await request(next, authorization);
    yield page.values;
    next = page.next;
  }
}

async function listRepositories(workspace, since, authorization) {
  const query = new URLSearchParams({ pagelen: "100", q: `updated_on >= ${since}`, fields: "next,values.slug" });
  const url = `${API}/repositories/${encodeURIComponent(workspace)}?${query}`;
  const pages = await Array.fromAsync(readPages(url, authorization));
  return pages.flat().map((repository) => ({ workspace, slug: repository.slug }));
}

async function listCommits({ workspace, slug }, since, authorization) {
  const fields = "next,values.date,values.message,values.author.raw,values.parents.hash";
  const query = new URLSearchParams({ pagelen: "100", fields });
  const url = `${API}/repositories/${encodeURIComponent(workspace)}/${encodeURIComponent(slug)}/commits?${query}`;
  const commits = [];
  for await (const page of readPages(url, authorization)) {
    const recent = page.filter((commit) => toDay(commit.date) >= since);
    commits.push(...recent);
    if (!recent.length) return commits;
  }
  return commits;
}

function isOwnCommit(commit, emails) {
  const author = commit.author.raw.toLowerCase();
  return commit.parents.length < 2 && emails.some((email) => author.includes(`<${email.toLowerCase()}>`));
}

function countByDay(commits) {
  const unique = new Map(commits.map((commit) => [`${commit.date}\t${commit.message.split("\n")[0]}`, toDay(commit.date)]));
  const days = [...unique.values()].sort();
  return days.reduce((counts, day) => ({ ...counts, [day]: (counts[day] ?? 0) + 1 }), {});
}

async function main() {
  const { authorization, workspaces } = readSettings();
  const { authorEmails } = JSON.parse(await readFile(new URL("profile.config.json", ROOT), "utf8"));
  const since = `${toDay(new Date()).slice(0, 4)}-01-01`;
  const repositories = [];
  for (const workspace of workspaces) repositories.push(...(await listRepositories(workspace, since, authorization)));
  const commits = [];
  for (const repository of repositories) commits.push(...(await listCommits(repository, since, authorization)));
  const counts = countByDay(commits.filter((commit) => isOwnCommit(commit, authorEmails)));
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!total) throw new Error("No commits found, keeping the current file");
  await writeFile(OUTPUT, `${JSON.stringify(counts, null, 1)}\n`);
  console.log(`${total} commits from ${repositories.length} repositories`);
}

await main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
