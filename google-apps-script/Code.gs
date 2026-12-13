const EASY_API = "https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList";
const PRODUCT_API = "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnInq08";
const SHARED_TERM_PREFIX = "ADR_SHARED_TERM_";
const SHARED_TERM_LIMIT = 1200;

function jsonOutput(result, callback) {
  const json = JSON.stringify(result);
  if (callback && /^[A-Za-z_$][0-9A-Za-z_$.]*$/.test(callback)) {
    return ContentService.createTextOutput(callback + "(" + json + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return ContentService.createTextOutput(json).setMimeType(ContentService.MimeType.JSON);
}

function getSharedTerms() {
  const props = PropertiesService.getScriptProperties().getProperties();
  return Object.keys(props)
    .filter(key => key.indexOf(SHARED_TERM_PREFIX) === 0)
    .map(key => {
      try { return JSON.parse(props[key]); } catch (err) { return null; }
    })
    .filter(item => item && item.term && ["name", "ingredient"].includes(item.mode))
    .sort((a, b) => String(b.updatedAt || "").localeCompare(String(a.updatedAt || "")))
    .slice(0, SHARED_TERM_LIMIT)
    .map(item => ({term:item.term, mode:item.mode}));
}

function saveOfficialTerms(items) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return;
  try {
    const props = PropertiesService.getScriptProperties();
    const now = new Date().toISOString();
    const additions = {};
    (items || []).forEach(item => {
      [["name", item.name], ["ingredient", item.ingredient]].forEach(([mode, value]) => {
        const term = String(value || "").trim().replace(/\\s+/g, " ").slice(0, 100);
        if (!term || term.length < 2 || /[<>\\[\\]{}]/.test(term)) return;
        const key = SHARED_TERM_PREFIX + mode + "_" + Utilities.base64EncodeWebSafe(term.toLocaleLowerCase("ko-KR")).replace(/=+$/g, "");
        additions[key] = JSON.stringify({term:term, mode:mode, updatedAt:now});
      });
    });
    const existing = props.getProperties();
    const keys = Object.keys(existing).filter(key => key.indexOf(SHARED_TERM_PREFIX) === 0);
    const newKeys = Object.keys(additions).filter(key => !existing[key]);
    const room = Math.max(0, SHARED_TERM_LIMIT - keys.length);
    Object.keys(additions).forEach(key => {
      if (existing[key] || newKeys.indexOf(key) >= 0 && newKeys.indexOf(key) < room) props.setProperty(key, additions[key]);
    });
  } finally {
    lock.releaseLock();
  }
}

function doGet(e) {
  const q = String((e && e.parameter && e.parameter.q) || "").trim().slice(0, 80);
  const mode = String((e && e.parameter && e.parameter.mode) || "symptom");
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  try {
    if (mode === "terms") return jsonOutput({count:getSharedTerms().length, terms:getSharedTerms()}, callback);
    if (!q) throw new Error("검색어를 입력해 주세요.");
    if (!["symptom", "name", "ingredient"].includes(mode)) throw new Error("지원하지 않는 검색 방식입니다.");
    const props = PropertiesService.getScriptProperties();
    const keys = ["MFDS_API_KEY", "DATA_GO_KR_API_KEY", "DATA_GO_KR_API_KEY2", "DATA_GO_KR_API_KEY3"]
      .map(k => props.getProperty(k)).filter(Boolean);
    if (!keys.length) throw new Error("Apps Script 설정에 공공데이터 API 키가 없습니다.");

    const params = { pageNo: "1", numOfRows: "30", type: "json" };
    let endpoint = EASY_API;
    if (mode === "symptom") params.efcyQesitm = q;
    else if (mode === "name") params.itemName = q;
    else { endpoint = PRODUCT_API; params.item_ingr_name = q; }

    let payload, lastError;
    for (const key of keys) {
      try {
        const requestParams = {...params, serviceKey:key};
        const query = Object.keys(requestParams)
          .map(k => encodeURIComponent(k) + "=" + encodeURIComponent(requestParams[k])).join("&");
        const response = UrlFetchApp.fetch(endpoint + "?" + query, { muteHttpExceptions:true });
        if (response.getResponseCode() < 200 || response.getResponseCode() >= 300) throw new Error("공공 API HTTP " + response.getResponseCode());
        payload = JSON.parse(response.getContentText());
        const header = payload.header || (payload.response && payload.response.header) || {};
        const code = String(header.resultCode || header.result_code || "00");
        if (code !== "00" && code !== "0000") throw new Error(header.resultMsg || header.result_msg || "공공 API 응답 오류 " + code);
        break;
      } catch (err) { lastError = err; payload = null; }
    }
    if (!payload) throw lastError || new Error("공공 API 요청 실패");

    const body = payload.body || (payload.response && payload.response.body) || payload;
    let raw = body.items && (body.items.item || body.items) || body.item || [];
    if (!Array.isArray(raw)) raw = raw ? [raw] : [];
    const get = (o, names) => {
      for (const n of names) if (o[n] !== undefined && o[n] !== null && String(o[n]).trim()) return String(o[n]).trim();
      return "";
    };
    const items = raw.map(o => ({
      name:get(o,["itemName","ITEM_NAME","item_name","Prduct","prduct","제품명","품목명"]),
      ingredient:get(o,["main_item_ingr","MAIN_ITEM_INGR","item_ingr_name","ITEM_INGR_NAME","성분명","주성분"]),
      company:get(o,["entpName","ENTP_NAME","entp_name","업체명"]),
      itemCode:get(o,["itemSeq","ITEM_SEQ","item_seq","품목기준코드"]),
      efficacy:get(o,["efcyQesitm","EFCY_QESITM","efcy_qesitm","EE_DOC_DATA","ee_doc_data","효능효과"]),
      usage:get(o,["useMethodQesitm","USE_METHOD_QESITM","use_method_qesitm"]),
      warnings:[get(o,["atpnWarnQesitm","ATPN_WARN_QESITM","atpn_warn_qesitm"]),get(o,["atpnQesitm","ATPN_QESITM","atpn_qesitm"])].filter(Boolean).join("\\n"),
      interactions:get(o,["intrcQesitm","INTRC_QESITM","intrc_qesitm"]),
      adverseEffects:get(o,["seQesitm","SE_QESITM","se_qesitm"]),
      source:mode === "ingredient" ? "식품의약품안전처 의약품 제품 허가정보" : "식품의약품안전처 의약품개요정보(e약은요)"
    })).filter(x => x.name);
    const unique = Object.values(items.reduce((acc,x) => { acc[x.itemCode || x.name] = x; return acc; }, {})).slice(0,30);
    saveOfficialTerms(unique);
    return jsonOutput({query:q, mode:mode, count:unique.length, items:unique}, callback);
  } catch (err) {
    return jsonOutput({error:String(err && err.message || err)}, callback);
  }
}
