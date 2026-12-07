const EASY_API = "https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList";
const PRODUCT_API = "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnInq08";
const ALLOWED_ORIGIN = "https://hsc-class01.github.io";

function cors(origin) {
  const allowed = origin === ALLOWED_ORIGIN || origin === "http://localhost:3000";
  return {
    "Access-Control-Allow-Origin": allowed ? origin : ALLOWED_ORIGIN,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Vary": "Origin"
  };
}
function itemsOf(payload) {
  const body = payload?.body ?? payload?.response?.body ?? payload;
  const raw = body?.items?.item ?? body?.items ?? body?.item ?? [];
  return Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
}
function val(record, keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  return "";
}
function normalize(record, mode) {
  return {
    name: val(record, ["itemName","ITEM_NAME","item_name","Prduct","prduct","제품명","품목명"]),
    ingredient: val(record, ["main_item_ingr","MAIN_ITEM_INGR","item_ingr_name","ITEM_INGR_NAME","성분명","주성분"]),
    company: val(record, ["entpName","ENTP_NAME","entp_name","업체명"]),
    itemCode: val(record, ["itemSeq","ITEM_SEQ","item_seq","품목기준코드"]),
    efficacy: val(record, ["efcyQesitm","EFCY_QESITM","efcy_qesitm","EE_DOC_DATA","ee_doc_data","효능효과"]),
    usage: val(record, ["useMethodQesitm","USE_METHOD_QESITM","use_method_qesitm"]),
    warnings: [val(record, ["atpnWarnQesitm","ATPN_WARN_QESITM","atpn_warn_qesitm"]), val(record, ["atpnQesitm","ATPN_QESITM","atpn_qesitm"])].filter(Boolean).join("\n"),
    interactions: val(record, ["intrcQesitm","INTRC_QESITM","intrc_qesitm"]),
    adverseEffects: val(record, ["seQesitm","SE_QESITM","se_qesitm"]),
    source: mode === "ingredient" ? "식품의약품안전처 의약품 제품 허가정보" : "식품의약품안전처 의약품개요정보(e약은요)"
  };
}
async function requestApi(base, params, env) {
  const keys = [...new Set([env.MFDS_API_KEY, env.DATA_GO_KR_API_KEY, env.DATA_GO_KR_API_KEY2, env.DATA_GO_KR_API_KEY3].filter(Boolean))];
  if (!keys.length) throw new Error("API 인증키가 Worker에 등록되지 않았습니다.");
  let lastError;
  for (const key of keys) {
    const url = new URL(base);
    for (const [name, value] of Object.entries(params)) url.searchParams.set(name, value);
    url.searchParams.set("serviceKey", key);
    try {
      const response = await fetch(url.toString(), { cf: { cacheTtl: 1800, cacheEverything: true } });
      if (!response.ok) throw new Error("공공 API HTTP " + response.status);
      const payload = await response.json();
      const header = payload?.header ?? payload?.response?.header;
      const code = String(header?.resultCode ?? header?.result_code ?? "00");
      if (code !== "00" && code !== "0000") throw new Error(header?.resultMsg ?? header?.result_msg ?? "공공 API 응답 오류 " + code);
      return payload;
    } catch (error) { lastError = error; }
  }
  throw lastError || new Error("공공 API 요청에 실패했습니다.");
}
export default {
  async fetch(request, env) {
    const origin = request.headers.get("Origin") || "";
    const headers = cors(origin);
    if (request.method === "OPTIONS") return new Response(null, { headers });
    const url = new URL(request.url);
    if (url.pathname === "/health") return Response.json({ ok: true, service: "LMY ADR search API" }, { headers });
    if (url.pathname !== "/api/search" || request.method !== "GET") return Response.json({ error: "Not found" }, { status: 404, headers });
    const q = (url.searchParams.get("q") || "").trim().slice(0, 80);
    const mode = url.searchParams.get("mode") || "symptom";
    if (!q) return Response.json({ error: "검색어를 입력해 주세요." }, { status: 400, headers });
    if (!["symptom", "name", "ingredient"].includes(mode)) return Response.json({ error: "지원하지 않는 검색 방식입니다." }, { status: 400, headers });
    try {
      const params = { pageNo: "1", numOfRows: "30", type: "json" };
      let endpoint = EASY_API;
      if (mode === "symptom") params.efcyQesitm = q;
      else if (mode === "name") params.itemName = q;
      else { endpoint = PRODUCT_API; params.item_ingr_name = q; }
      const payload = await requestApi(endpoint, params, env);
      const results = itemsOf(payload).map(item => normalize(item, mode)).filter(item => item.name);
      const unique = [...new Map(results.map(item => [item.itemCode || item.name, item])).values()].slice(0, 30);
      return Response.json({ query: q, mode, count: unique.length, items: unique, source: mode === "ingredient" ? "식품의약품안전처 의약품 제품 허가정보" : "식품의약품안전처 의약품개요정보(e약은요)" }, {
        headers: { ...headers, "Cache-Control": "public, max-age=300" }
      });
    } catch (error) {
      return Response.json({ error: error instanceof Error ? error.message : "검색 중 오류가 발생했습니다." }, { status: 502, headers });
    }
  }
};
