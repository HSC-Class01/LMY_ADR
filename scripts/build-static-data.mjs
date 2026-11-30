import fs from "node:fs/promises";
import path from "node:path";
const dataDir = path.join(process.cwd(), "public", "data");
function parseCsv(text) {
  const rows = []; let row = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') { if (quoted && text[i + 1] === '"') { cell += '"'; i++; } else quoted = !quoted; }
    else if (ch === "," && !quoted) { row.push(cell); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = ""; if (row.some(v => v.length)) rows.push(row); row = [];
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}
const results = [];
async function addRows(filename, type, prefix) {
  const rows = parseCsv(await fs.readFile(path.join(dataDir, filename), "utf8"));
  const headers = rows[0] || [];
  for (const row of rows.slice(1)) {
    const rank = Number(row[0]);
    for (let year = 2019; year <= 2025; year++) {
      const name = row[headers.indexOf(prefix + "(" + year + ")")] || "";
      const reports = Number(row[headers.indexOf("연도별보고건수(" + year + ")")] || 0);
      if (name && Number.isFinite(reports)) results.push({ type, year, rank, name, reports });
    }
  }
}
await addRows("adr-symptoms-2025-12-31.csv", "symptom", "연도별증상");
await addRows("adr-efficacy-groups-2025-12-31.csv", "class", "연도별효능군");
results.sort((a,b) => b.year-a.year || a.rank-b.rank);
await fs.writeFile(path.join(dataDir, "adr-search.json"), JSON.stringify({
  dataThrough:"2025-12-31", source:"한국의약품안전관리원 연도별 이상사례 보고 현황", items:results
}, null, 2) + "\n");
console.log("Built static adverse-event search index: " + results.length + " rows");
