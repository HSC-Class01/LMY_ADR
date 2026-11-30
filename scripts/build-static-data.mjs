import fs from "node:fs/promises";
import path from "node:path";
import { buildAnalysis } from "./lib/adr-analysis.mjs";

const dataDir = path.join(process.cwd(), "public", "data");
const files = {
  annual: "adr-annual-total-2025-12-31.csv",
  symptom: "adr-symptoms-2025-12-31.csv",
  class: "adr-efficacy-groups-2025-12-31.csv",
};
const read = name => fs.readFile(path.join(dataDir, name), "utf8");
const analysis = buildAnalysis(await read(files.annual), await read(files.symptom), await read(files.class));
analysis.dataThrough = "2025-12-31";
analysis.sourceFiles = files;
analysis.source = "저장소에 등록된 이상사례 보고 통계 CSV";
analysis.officialSourceUrl = "https://nedrug.mfds.go.kr/bbs/2";
analysis.verification = "CSV 내부 합계·순위·건수 검증 완료. 공식 보고서와의 개별 수치 대조는 미완료.";
analysis.availability = [];
for (const [file, label] of [["drugs.json", "의약품 허가정보"], ["dur.json", "DUR 병용정보"], ["eyak.json", "e약은요 복약정보"]]) {
  const data = JSON.parse(await read(file));
  analysis.availability.push({ file, label, count: Array.isArray(data.items) ? data.items.length : 0, updatedAt: data.updatedAt ?? null });
}
await fs.writeFile(path.join(dataDir, "adr-analysis.json"), JSON.stringify(analysis, null, 2) + "\n");
await fs.writeFile(path.join(dataDir, "adr-search.json"), JSON.stringify({
  dataThrough: analysis.dataThrough, source: analysis.source,
  items: [...analysis.symptoms, ...analysis.classes].sort((a, b) => b.year - a.year || a.rank - b.rank),
}, null, 2) + "\n");
console.log("Validated " + analysis.annual.length + " annual totals and " + (analysis.symptoms.length + analysis.classes.length) + " ranking records; built dashboard and search data.");
