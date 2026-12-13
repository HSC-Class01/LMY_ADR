import fs from "node:fs/promises";
import path from "node:path";

const keys = [...new Set([
  process.env.MFDS_API_KEY,
  process.env.DATA_GO_KR_API_KEY,
  process.env.DATA_GO_KR_API_KEY2,
  process.env.DATA_GO_KR_API_KEY3
].map(value => (value || "").trim()).filter(Boolean))];
if (!keys.length) throw new Error("GitHub Actions에 API key secrets가 설정되어 있지 않습니다.");

const base = "https://apis.data.go.kr/1471000/DURPrdlstInfoService03/";
const operations = [
  ["getUsjntTabooInfoList03", "병용금기"],
  ["getSpcifyAgrdeTabooInfoList03", "특정연령대금기"],
  ["getPwnmTabooInfoList03", "임부금기"],
  ["getCpctyAtentInfoList03", "용량주의"],
  ["getMdctnPdAtentInfoList03", "투여기간주의"],
  ["getOdsnAtentInfoList03", "노인주의"],
  ["getEfcyDplctInfoList03", "효능군중복주의"],
  ["getSeobangjeongPartitnAtentInfoList03", "분할주의"],
  ["getDurPrdlstInfoList03", "DUR품목정보"]
];
function itemsOf(payload) {
  const body = payload?.body ?? payload?.response?.body ?? payload;
  const raw = body?.items?.item ?? body?.items ?? body?.item ?? [];
  return Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
}
async function call(url) {
  let last = "요청 실패";
  for (let i = 0; i < keys.length; i++) {
    const requestUrl = new URL(url);
    requestUrl.searchParams.set("serviceKey", keys[i]);
    try {
      const response = await fetch(requestUrl, { headers: { accept: "application/json" } });
      const raw = await response.text();
      let payload;
      try { payload = JSON.parse(raw.replace(/^\uFEFF/, "")); }
      catch { throw new Error("HTTP " + response.status + ", JSON이 아닌 응답(" + raw.slice(0, 100).replace(/\s+/g, " ") + ")"); }
      const header = payload?.header ?? payload?.response?.header;
      const code = String(header?.resultCode ?? header?.result_code ?? "00");
      if (!response.ok || !["00", "0000"].includes(code)) {
        const message = String(header?.resultMsg ?? header?.result_msg ?? payload?.message ?? payload?.error ?? JSON.stringify(payload).slice(0, 240));
        throw new Error("HTTP " + response.status + " / API " + code + ": " + message);
      }
      return payload;
    } catch (error) {
      last = error instanceof Error ? error.message : String(error);
    }
  }
  throw new Error(last);
}
const catalogRaw = await fs.readFile(path.join("public", "data", "drugs.json"), "utf8");
const catalog = JSON.parse(catalogRaw);
const catalogCodes = new Set((catalog.items || []).map(item => String(item.itemCode || "").trim()).filter(Boolean));
const value = (record, names) => {
  for (const name of names) {
    const found = record?.[name];
    if (found !== undefined && found !== null && String(found).trim()) return String(found).trim();
  }
  return "";
};
const results = [];
for (const [operation, label] of operations) {
  const url = new URL(operation, base);
  url.search = new URLSearchParams({ pageNo: "1", numOfRows: "5", type: "json", typeName: label }).toString();
  try {
    const payload = await call(url);
    const records = itemsOf(payload);
    const body = payload?.body ?? payload?.response?.body ?? payload;
    results.push({
      operation, label, ok: true,
      totalCount: Number(body?.totalCount ?? body?.total_count ?? records.length),
      sampleCount: records.length,
      sampleFields: records[0] ? Object.keys(records[0]) : [],
      matchedCatalogCount: records.filter(record => catalogCodes.has(value(record, ["ITEM_SEQ", "itemSeq", "item_seq"]))).length,
      sampleRecords: records.slice(0, 5).map(record => {
        const itemSeq = value(record, ["ITEM_SEQ", "itemSeq", "item_seq"]);
        return {
          itemSeq,
          itemName: value(record, ["ITEM_NAME", "itemName", "item_name"]),
          mixtureItemSeq: value(record, ["MIXTURE_ITEM_SEQ", "mixtureItemSeq"]),
          mixtureItemName: value(record, ["MIXTURE_ITEM_NAME", "mixtureItemName"]),
          ingredient: value(record, ["INGR_KOR_NAME", "INGR_NAME", "ingrKorName", "ingrName"]),
          reason: value(record, ["PROHBT_CONTENT", "REMARK", "prohbtContent", "remark"]).slice(0, 240),
          matchesCatalog: Boolean(itemSeq && catalogCodes.has(itemSeq))
        };
      })
    });
    console.log(label + ": OK (" + records.length + " sample records)");
  } catch (error) {
    results.push({ operation, label, ok: false, error: error instanceof Error ? error.message : String(error) });
    console.log(label + ": FAILED (" + (error instanceof Error ? error.message : String(error)) + ")");
  }
}
// Probe the API's practical page-size limit before attempting a full collection.
let paginationProbe = { ok: false, requestedRows: 1000, returnedRows: 0, error: "not tested" };
try {
  const probeUrl = new URL("getUsjntTabooInfoList03", base);
  probeUrl.search = new URLSearchParams({ pageNo: "1", numOfRows: "1000", type: "json", typeName: "병용금기" }).toString();
  const probePayload = await call(probeUrl);
  const probeBody = probePayload?.body ?? probePayload?.response?.body ?? probePayload;
  const probeRecords = itemsOf(probePayload);
  paginationProbe = {
    ok: true,
    requestedRows: 1000,
    returnedRows: probeRecords.length,
    totalCount: Number(probeBody?.totalCount ?? probeBody?.total_count ?? 0),
    matchedCatalogCount: probeRecords.filter(record => catalogCodes.has(value(record, ["ITEM_SEQ", "itemSeq", "item_seq"]))).length
  };
} catch (error) {
  paginationProbe = { ok: false, requestedRows: 1000, returnedRows: 0, error: error instanceof Error ? error.message : String(error) };
}

const output = {
  checkedAt: new Date().toISOString(),
  api: "식품의약품안전처 DUR 품목정보",
  endpointBase: base,
  keyCount: keys.length,\n  paginationProbe,
  successCount: results.filter(result => result.ok && result.sampleCount > 0).length,
  results
};
await fs.mkdir("artifacts", { recursive: true });
await fs.writeFile(path.join("artifacts", "dur-api-test.json"), JSON.stringify(output, null, 2) + "\n");
if (!results.some(result => result.ok && result.sampleCount > 0)) {
  throw new Error("DUR API에서 샘플 데이터가 하나도 반환되지 않았습니다. 결과 artifact에서 API 권한/경로를 확인하세요.");
}
