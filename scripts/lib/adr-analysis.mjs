export function parseCsv(text) {
  const rows = [];
  let row = [], cell = "", quoted = false;
  text = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (ch === '"') {
      if (quoted && text[i + 1] === '"') { cell += '"'; i++; }
      else quoted = !quoted;
    } else if (ch === "," && !quoted) { row.push(cell.trim()); cell = ""; }
    else if ((ch === "\n" || ch === "\r") && !quoted) {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell.trim()); cell = "";
      if (row.some(v => v.length)) rows.push(row);
      row = [];
    } else cell += ch;
  }
  if (quoted) throw new Error("CSV 따옴표가 닫히지 않았습니다.");
  if (cell.length || row.length) { row.push(cell.trim()); rows.push(row); }
  if (!rows.length || rows.some(r => r.length !== rows[0].length)) throw new Error("CSV 열 개수가 일치하지 않습니다.");
  if (new Set(rows[0]).size !== rows[0].length) throw new Error("CSV에 중복 열이 있습니다.");
  return rows;
}

const integer = (value, context) => {
  if (!/^\d+$/.test(String(value))) throw new Error(`${context}: 음이 아닌 정수 건수가 필요합니다.`);
  const number = Number(value);
  if (!Number.isSafeInteger(number)) throw new Error(`${context}: 유효하지 않은 건수입니다.`);
  return number;
};

export function canonicalName(name, type) {
  const korean = name.replace(/\s*\([^)]*\)/g, "").trim();
  if (type === "symptom" && ["오심", "구역"].includes(korean)) return "구역";
  if (type === "class" && korean.replace(/[\s·.]/g, "") === "해열진통소염제") return "해열·진통·소염제";
  return korean;
}

export function percentChange(current, previous) {
  return previous == null || previous === 0 ? null : (current - previous) / previous * 100;
}

export function buildAnalysis(annualCsv, symptomCsv, classCsv) {
  const [headers, ...rows] = parseCsv(annualCsv);
  if (headers[0] !== "연도" || !headers.includes("합계")) throw new Error("연간 합계 CSV의 필수 열이 없습니다.");
  const channels = headers.filter(h => !["연도", "합계"].includes(h));
  const annual = rows.map(row => {
    const entry = Object.fromEntries(headers.map((h, i) => [h, row[i]]));
    const year = integer(entry["연도"], "연도"), total = integer(entry["합계"], `${year} 합계`);
    const reporters = channels.map(name => ({ name: name.replaceAll("_", ""), reports: integer(entry[name], `${year} ${name}`) }));
    if (reporters.reduce((sum, r) => sum + r.reports, 0) !== total) throw new Error(`${year}: 보고자별 합계와 전체 합계가 다릅니다.`);
    return { year, total, reporters };
  }).sort((a, b) => a.year - b.year);
  if (!annual.length || new Set(annual.map(r => r.year)).size !== annual.length) throw new Error("연간 데이터가 비었거나 연도가 중복됩니다.");
  const years = annual.map(r => r.year);
  function ranking(csv, type) {
    const [head, ...data] = parseCsv(csv);
    const items = [];
    for (const year of years) {
      const nameColumn = head.indexOf(`연도별증상(${year})`), countColumn = head.indexOf(`연도별보고건수(${year})`);
      if (head[0] !== "순위" || nameColumn < 0 || countColumn < 0) throw new Error(`${type} ${year}: 필수 열이 없습니다.`);
      const ranks = new Set(), names = new Set();
      for (const row of data) {
        const originalName = row[nameColumn], name = canonicalName(originalName, type);
        const rank = integer(row[0], "순위"), reports = integer(row[countColumn], `${year} ${name}`);
        if (!name || rank < 1 || rank > 10 || ranks.has(rank) || names.has(name)) throw new Error(`${type} ${year}: 항목명 또는 순위가 잘못됐습니다.`);
        ranks.add(rank); names.add(name);
        items.push({ type, year, rank, name, originalName, reports });
      }
      if (ranks.size !== 10) throw new Error(`${type} ${year}: 상위 10개 순위가 모두 필요합니다.`);
      const sorted = items.filter(r => r.year === year).sort((a, b) => a.rank - b.rank);
      if (sorted.some((r, i) => i > 0 && r.reports > sorted[i - 1].reports)) throw new Error(`${type} ${year}: 순위와 건수가 일치하지 않습니다.`);
    }
    return items.sort((a, b) => a.year - b.year || a.rank - b.rank);
  }
  return {
    years,
    annual: annual.map((row, i) => ({ ...row, change: annual[i - 1]?.year === row.year - 1 ? row.total - annual[i - 1].total : null,
      yoy: annual[i - 1]?.year === row.year - 1 ? percentChange(row.total, annual[i - 1].total) : null })),
    symptoms: ranking(symptomCsv, "symptom"),
    classes: ranking(classCsv, "class"),
  };
}
