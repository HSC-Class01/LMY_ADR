import { NextRequest, NextResponse } from "next/server";
import { readFile } from "node:fs/promises";
import path from "node:path";

function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = "", quoted = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) {
      row.push(cell); cell = "";
    } else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell); cell = "";
      if (row.some((v) => v.length)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (cell.length || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

function norm(value: string) {
  return value.toLocaleLowerCase("ko-KR").replace(/[\s·.,()_-]/g, "");
}

export async function GET(request: NextRequest) {
  const q = (request.nextUrl.searchParams.get("q") || "").trim();
  const type = request.nextUrl.searchParams.get("type") === "class" ? "class" : "symptom";
  if (!q) return NextResponse.json({ error: "검색어를 입력해 주세요." }, { status: 400 });

  const filename = type === "class"
    ? "adr-efficacy-groups-2025-12-31.csv"
    : "adr-symptoms-2025-12-31.csv";
  const fullPath = path.join(process.cwd(), "public", "data", filename);
  const csv = await readFile(fullPath, "utf8");
  const rows = parseCsv(csv);
  const headers = rows[0];
  const needle = norm(q);
  const matches: { year: number; rank: number; name: string; reports: number }[] = [];

  for (const row of rows.slice(1)) {
    const rank = Number(row[0]);
    for (let year = 2019; year <= 2025; year++) {
      const nameIndex = headers.indexOf(`연도별증상(${year})`);
      const countIndex = headers.indexOf(`연도별보고건수(${year})`);
      const name = row[nameIndex] || "";
      const reports = Number(row[countIndex] || 0);
      if (name && norm(name).includes(needle)) matches.push({ year, rank, name, reports });
    }
  }

  matches.sort((a, b) => b.year - a.year || a.rank - b.rank);
  return NextResponse.json({
    query: q,
    type,
    resultCount: matches.length,
    results: matches,
    dataThrough: "2025-12-31",
    source: "한국의약품안전관리원 연도별 이상사례 보고 현황",
    note: "이 수치는 이상사례 보고 건수이며 약물과 증상 사이의 인과관계가 확정된 부작용 건수 또는 발생률을 의미하지 않습니다. 이 자료는 연도별 상위 10개 항목만 포함합니다."
  });
}
