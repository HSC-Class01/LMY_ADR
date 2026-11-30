import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { buildAnalysis, canonicalName, parseCsv, percentChange } from "../scripts/lib/adr-analysis.mjs";

const read = file => fs.readFileSync(new URL(`../public/data/${file}-2025-12-31.csv`, import.meta.url), "utf8");
const input = [read("adr-annual-total"), read("adr-symptoms"), read("adr-efficacy-groups")];
const data = buildAnalysis(...input);

test("실제 CSV의 연간 합계·증감률과 순위 140행을 검증", () => {
  assert.deepEqual(data.years, [2019, 2020, 2021, 2022, 2023, 2024, 2025]);
  const latest = data.annual.at(-1);
  assert.equal(latest.total, 277279);
  assert.equal(latest.change, 23793);
  assert.ok(Math.abs(latest.yoy - 23793 / 253486 * 100) < 0.000001);
  assert.equal(data.symptoms.length + data.classes.length, 140);
  assert.equal(data.symptoms.find(x => x.year === 2025 && x.rank === 1).reports, 35800);
  assert.equal(data.classes.find(x => x.year === 2025 && x.rank === 1).reports, 33441);
});
test("증상·효능군의 표기 차이를 통합하고 원표기를 보존", () => {
  assert.equal(canonicalName("오심", "symptom"), "구역");
  assert.equal(canonicalName("구역 (Nausea)", "symptom"), "구역");
  assert.equal(canonicalName("해열.진통.소염제", "class"), "해열·진통·소염제");
  assert.equal(data.symptoms.filter(x => x.name === "구역").length, 7);
  assert.equal(data.symptoms.find(x => x.year === 2019 && x.name === "구역").originalName, "오심");
});
test("미수록 연도와 0인 분모에서 증감률을 만들지 않음", () => {
  assert.equal(percentChange(100, null), null);
  assert.equal(percentChange(100, 0), null);
  assert.equal(data.classes.find(x => x.year === 2025 && x.name === "백신류"), undefined);
  assert.equal(data.annual[0].yoy, null);
});
test("CSV 따옴표 안의 쉼표·줄바꿈과 BOM·CRLF", () => {
  assert.deepEqual(parseCsv('\uFEFFa,b\r\n"주로 그람양성, 음성균","two\nlines"\r\n'), [["a", "b"], ["주로 그람양성, 음성균", "two\nlines"]]);
  assert.throws(() => parseCsv('a,b\n"unclosed,x'), /따옴표/);
});
test("합계 불일치·누락 건수·중복 순위를 거부", () => {
  assert.throws(() => buildAnalysis(input[0].replace("262983", "262982"), ...input.slice(1)), /합계/);
  assert.throws(() => buildAnalysis(input[0], input[1].replace("35800", ""), input[2]), /정수/);
  assert.throws(() => buildAnalysis(input[0], input[1].replace("2,소양증", "1,소양증"), input[2]), /순위/);
});
