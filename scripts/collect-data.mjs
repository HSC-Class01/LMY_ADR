import fs from "node:fs/promises";
import path from "node:path";
const dataDir = path.join(process.cwd(), "public", "data");
await fs.mkdir(dataDir, { recursive: true });
const apiKeys = [...new Set([
  process.env.MFDS_API_KEY,
  process.env.DATA_GO_KR_API_KEY,
  process.env.DATA_GO_KR_API_KEY2,
  process.env.DATA_GO_KR_API_KEY3
].map(value => (value || "").trim()).filter(Boolean))];
if (!apiKeys.length) throw new Error("GitHub Actions Secrets에 공공데이터 API 키를 등록해야 합니다.");
const productKey = apiKeys[0];
let keyCursor = 0;
const productEndpoint = "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnInq08";
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));
function findItems(payload) {
  const body = payload?.body ?? payload?.response?.body ?? payload;
  const raw = body?.items?.item ?? body?.items ?? body?.item ?? [];
  return Array.isArray(raw) ? raw : raw && typeof raw === "object" ? [raw] : [];
}
function pick(record, keys) {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null && String(value).trim() !== "") return String(value).trim();
  }
  return "";
}
function normalizeProduct(record) {
  return {
    name:pick(record,["item_name","ITEM_NAME","Prduct","prduct","제품명","품목명"]),
    ingredient:pick(record,["main_item_ingr","item_ingr_name","ITEM_INGR_NAME","성분명","주성분"]),
    company:pick(record,["entp_name","ENTP_NAME","업체명"]),
    itemCode:pick(record,["item_seq","ITEM_SEQ","prdlst_Stdr_code","품목기준코드"]),
    permitNumber:pick(record,["prduct_prmisn_no","PRDUCT_PRMISN_NO","품목허가번호"]),
    permitDate:pick(record,["item_permit_date","ITEM_PERMIT_DATE","허가일자"]),
    efficacy:"", usage:"", warnings:"", interactions:"", adverseEffects:"",
    source:"식품의약품안전처 의약품 제품 허가정보"
  };
}
async function fetchJson(url) {
  let lastError;
  const start = keyCursor++ % apiKeys.length;
  for (let attempt = 0; attempt < apiKeys.length; attempt++) {
    const key = apiKeys[(start + attempt) % apiKeys.length];
    const requestUrl = new URL(url);
    requestUrl.searchParams.set("serviceKey", key);
    try {
      const response = await fetch(requestUrl, { headers:{accept:"application/json"} });
      if (!response.ok) throw new Error("API 요청 실패: HTTP " + response.status);
      const payload = await response.json();
      const header = payload?.header ?? payload?.response?.header;
      const resultCode = String(header?.resultCode ?? header?.result_code ?? "00");
      if (resultCode !== "00" && resultCode !== "0000") {
        throw new Error("API 응답 오류 " + resultCode + ": " + (header?.resultMsg ?? header?.result_msg ?? "공공데이터 API 오류"));
      }
      return payload;
    } catch (error) {
      lastError = error;
      console.warn("API 키 " + (attempt + 1) + "/" + apiKeys.length + " 요청 실패: " + (error instanceof Error ? error.message : String(error)));
    }
  }
  throw lastError ?? new Error("모든 공공데이터 API 키 요청 실패");
}
async function collectProducts() {
  const all = []; let totalCount = Infinity; const pageSize = 100;
  for (let page = 1; page <= 500 && all.length < totalCount; page++) {
    const url = new URL(productEndpoint);
    url.search = new URLSearchParams({pageNo:String(page),numOfRows:String(pageSize),type:"json"}).toString();
    const payload = await fetchJson(url);
    const body = payload?.body ?? payload?.response?.body ?? payload;
    const total = Number(body?.totalCount ?? body?.total_count ?? 0);
    if (Number.isFinite(total) && total > 0) totalCount = total;
    const items = findItems(payload);
    if (!items.length) break;
    all.push(...items.map(normalizeProduct).filter(item => item.name));
    if (items.length < pageSize) break;
    await sleep(250);
  }
  const records = [...new Map(all.map(item => [item.itemCode || item.name + "-" + item.company,item])).values()];
  await fs.writeFile(path.join(dataDir,"drugs.json"),JSON.stringify({
    source:"식품의약품안전처 의약품 제품 허가정보",updatedAt:new Date().toISOString(),count:records.length,items:records
  },null,2) + "\n");
  console.log("Saved " + records.length + " medicine product records");
}
async function collectOptional({endpoint,key,output,label}) {
  if (!endpoint || !key) { console.log(label + ": API URL 또는 인증키가 없어 수집을 건너뜁니다."); return; }
  const all=[]; const pageSize=100;
  for (let page=1;page<=500;page++) {
    const url=new URL(endpoint);
    url.search=new URLSearchParams({pageNo:String(page),numOfRows:String(pageSize),type:"json"}).toString();
    const payload=await fetchJson(url); const items=findItems(payload);
    if (!items.length) break; all.push(...items); if (items.length<pageSize) break; await sleep(250);
  }
  await fs.writeFile(path.join(dataDir,output),JSON.stringify({
    source:label,updatedAt:new Date().toISOString(),count:all.length,items:all
  },null,2) + "\n");
  console.log(label + ": saved " + all.length + " records");
}
await collectProducts();

// e약은요: 일반의약품의 효능·효과, 사용법, 주의사항 등을 가져와 증상 검색과 상세정보에 연결합니다.
async function collectEasyDrugInfo() {
  const endpoint = process.env.MFDS_EYAK_API_URL || "https://apis.data.go.kr/1471000/DrbEasyDrugInfoService/getDrbEasyDrugList";
  const all = []; const pageSize = 100; let totalCount = Infinity;
  try {
    for (let page = 1; page <= 500 && all.length < totalCount; page++) {
      const url = new URL(endpoint);
      url.search = new URLSearchParams({pageNo:String(page),numOfRows:String(pageSize),type:"json"}).toString();
      const payload = await fetchJson(url);
      const body = payload?.body ?? payload?.response?.body ?? payload;
      const total = Number(body?.totalCount ?? body?.total_count ?? 0);
      if (Number.isFinite(total) && total > 0) totalCount = total;
      const items = findItems(payload);
      if (!items.length) break;
      all.push(...items);
      if (items.length < pageSize) break;
      await sleep(250);
    }
    const pickAny = (record, keys) => pick(record, keys);
    const details = all.map(record => ({
      itemCode:pickAny(record,["itemSeq","ITEM_SEQ","item_seq"]),
      name:pickAny(record,["itemName","ITEM_NAME","item_name"]),
      efficacy:pickAny(record,["efcyQesitm","EFCY_QESITM","efcy_qesitm"]),
      usage:pickAny(record,["useMethodQesitm","USE_METHOD_QESITM","use_method_qesitm"]),
      warnings:pickAny(record,["atpnWarnQesitm","ATPN_WARN_QESITM","atpn_warn_qesitm"]) + (pickAny(record,["atpnQesitm","ATPN_QESITM","atpn_qesitm"]) ? "\n" + pickAny(record,["atpnQesitm","ATPN_QESITM","atpn_qesitm"]) : ""),
      interactions:pickAny(record,["intrcQesitm","INTRC_QESITM","intrc_qesitm"]),
      adverseEffects:pickAny(record,["seQesitm","SE_QESITM","se_qesitm"]),
      storage:pickAny(record,["depositMethodQesitm","DEPOSIT_METHOD_QESITM","deposit_method_qesitm"])
    })).filter(item => item.itemCode);
    const detailByCode = new Map(details.map(item => [item.itemCode,item]));
    const drugPath = path.join(dataDir,"drugs.json");
    const current = JSON.parse(await fs.readFile(drugPath,"utf8"));
    current.items = current.items.map(item => {
      const detail = detailByCode.get(item.itemCode);
      return detail ? {...item,...detail, name:item.name || detail.name} : item;
    });
    current.updatedAt = new Date().toISOString();
    current.efficacyCount = current.items.filter(item => Boolean(item.efficacy)).length;
    await fs.writeFile(drugPath,JSON.stringify(current,null,2) + "\n");
    await fs.writeFile(path.join(dataDir,"eyak.json"),JSON.stringify({
      source:"식품의약품안전처 의약품개요정보(e약은요)",updatedAt:new Date().toISOString(),count:details.length,items:all
    },null,2) + "\n");
    console.log("Merged e약은요 details for " + current.efficacyCount + " medicine products (" + details.length + " detail records)");
  } catch (error) {
    console.warn("e약은요 수집을 건너뜁니다: " + (error instanceof Error ? error.message : String(error)));
    console.warn("의약품 제품명 검색은 가능하지만 효능·효과 기반 증상 검색에는 e약은요 API 권한이 필요합니다.");
  }
}
await collectEasyDrugInfo();
await collectOptional({endpoint:process.env.MFDS_DUR_API_URL,key:process.env.MFDS_API_KEY || productKey,output:"dur.json",label:"식품의약품안전처 DUR"});
