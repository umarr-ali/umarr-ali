// Builds languages.svg: the languages of repositories you own and
// repositories you have contributed to (commits, pull requests, repo creation),
// weighted by code size.
//
//   GH_TOKEN=<token> node .github/scripts/languages.mjs languages.svg
//   SAMPLE=1 node .github/scripts/languages.mjs preview.svg   (no token, sample data)

import { writeFileSync } from "node:fs";

const OUT = process.argv[2] ?? "languages.svg";
const LIMIT = 8;          // languages shown by name; the rest become "Other"
const IGNORED = new Set(["HTML", "CSS", "Jupyter Notebook"]); // file-size heavy, not hand-written code

async function gql(query, variables = {}) {
  const res = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `bearer ${process.env.GH_TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "profile-languages",
    },
    body: JSON.stringify({ query, variables }),
  });
  const json = await res.json();
  if (!res.ok || json.errors) throw new Error(JSON.stringify(json.errors ?? json));
  return json.data;
}

const REPO_FIELDS = `
  pageInfo { hasNextPage endCursor }
  nodes {
    nameWithOwner
    isFork
    languages(first: 25, orderBy: { field: SIZE, direction: DESC }) {
      edges { size node { name color } }
    }
  }`;

const CONNECTIONS = {
  repositories: "first: 100, after: $after, ownerAffiliations: [OWNER], isFork: false",
  repositoriesContributedTo:
    "first: 100, after: $after, includeUserRepositories: true, contributionTypes: [COMMIT, PULL_REQUEST, REPOSITORY]",
};

async function collect(field) {
  const repos = [];
  let after = null;
  do {
    const data = await gql(
      `query($after: String) { viewer { ${field}(${CONNECTIONS[field]}) { ${REPO_FIELDS} } } }`,
      { after },
    );
    const page = data.viewer[field];
    repos.push(...page.nodes);
    after = page.pageInfo.hasNextPage ? page.pageInfo.endCursor : null;
  } while (after);
  return repos;
}

async function languageTotals() {
  if (process.env.SAMPLE) {
    return [
      ["Java", 5_400_000, "#b07219"], ["TypeScript", 1_100_000, "#3178c6"],
      ["JavaScript", 600_000, "#f1e05a"], ["Python", 300_000, "#3572A5"],
      ["Shell", 120_000, "#89e051"], ["Dockerfile", 60_000, "#384d54"],
      ["HTML", 50_000, "#e34c26"], ["CSS", 30_000, "#563d7c"], ["Go", 20_000, "#00ADD8"],
    ];
  }
  const seen = new Set();
  const totals = new Map();
  for (const repo of [...(await collect("repositories")), ...(await collect("repositoriesContributedTo"))]) {
    if (!repo || repo.isFork || seen.has(repo.nameWithOwner)) continue;
    seen.add(repo.nameWithOwner);
    for (const { size, node } of repo.languages.edges) {
      if (IGNORED.has(node.name)) continue;
      const t = totals.get(node.name) ?? { size: 0, color: node.color ?? "#8b949e" };
      t.size += size;
      totals.set(node.name, t);
    }
  }
  console.log(`Counted ${seen.size} repositories, ${totals.size} languages`);
  return [...totals].map(([name, { size, color }]) => [name, size, color]);
}

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

function render(entries) {
  entries.sort((a, b) => b[1] - a[1]);
  const total = entries.reduce((s, [, size]) => s + size, 0) || 1;
  const shown = entries.slice(0, LIMIT);
  const rest = entries.slice(LIMIT).reduce((s, [, size]) => s + size, 0);
  if (rest > 0) shown.push(["Other", rest, "#8b949e"]);
  const items = shown
    .map(([name, size, color]) => ({ name, color, pct: (size / total) * 100 }))
    .filter(({ pct }) => pct >= 0.05); // hide entries that would read "0.0%"

  const W = 960, PAD = 8, BAR_Y = 38, COLS = 4, ROW_H = 24, LIST_Y = 72;
  const rows = Math.ceil(items.length / COLS);
  const H = LIST_Y + (rows - 1) * ROW_H + 14;
  const font = `-apple-system, BlinkMacSystemFont, 'Segoe UI', Helvetica, Arial, sans-serif`;

  let x = PAD;
  const barW = W - PAD * 2;
  const segments = items
    .map(({ color, pct }) => {
      const w = (pct / 100) * barW;
      const seg = `<rect x="${x.toFixed(2)}" y="${BAR_Y}" width="${w.toFixed(2)}" height="8" fill="${esc(color)}"/>`;
      x += w;
      return seg;
    })
    .join("");

  const colW = barW / COLS;
  const legend = items
    .map(({ name, color, pct }, i) => {
      const cx = PAD + (i % COLS) * colW, cy = LIST_Y + Math.floor(i / COLS) * ROW_H;
      return `<circle cx="${(cx + 6).toFixed(2)}" cy="${cy - 4}" r="5" fill="${esc(color)}"/>` +
        `<text x="${(cx + 18).toFixed(2)}" y="${cy}" font-size="13" fill="#777">${esc(name)} <tspan fill="#999">${pct.toFixed(1)}%</tspan></text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" role="img" aria-label="Most used languages">
  <g font-family="${font}">
    <g transform="translate(${PAD} 9)" fill="#0366d6"><path fill-rule="evenodd" d="M1.75 1.5a.25.25 0 00-.25.25v12.5c0 .138.112.25.25.25h12.5a.25.25 0 00.25-.25V1.75a.25.25 0 00-.25-.25H1.75zM0 1.75C0 .784.784 0 1.75 0h12.5C15.216 0 16 .784 16 1.75v12.5A1.75 1.75 0 0114.25 16H1.75A1.75 1.75 0 010 14.25V1.75zm9.22 3.72a.75.75 0 000 1.06L10.69 8 9.22 9.47a.75.75 0 101.06 1.06l2-2a.75.75 0 000-1.06l-2-2a.75.75 0 00-1.06 0zM6.78 6.53a.75.75 0 00-1.06-1.06l-2 2a.75.75 0 000 1.06l2 2a.75.75 0 101.06-1.06L5.31 8l1.47-1.47z"/></g>
    <text x="${PAD + 24}" y="22" font-size="16" fill="#0366d6">Most used languages</text>
    <clipPath id="bar"><rect x="${PAD}" y="${BAR_Y}" width="${barW}" height="8" rx="4"/></clipPath>
    <g clip-path="url(#bar)">${segments}</g>
    ${legend}
  </g>
</svg>
`;
}

writeFileSync(OUT, render(await languageTotals()));
console.log(`Wrote ${OUT}`);
