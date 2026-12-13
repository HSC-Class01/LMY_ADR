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
  const startKey = keyCursor++ % apiKeys.length;
  const attempts = Math.max(apiKeys.length * 3, 3);
  for (let attempt = 0; attempt < attempts; attempt++) {
    const key = apiKeys[(startKey + attempt) % apiKeys.length];
    const requestUrl = new URL(url);
    requestUrl.searchParams.set("serviceKey", key);
    try {
      const response = await fetch(requestUrl, {
        headers:{accept:"application/json"},
        signal:AbortSignal.timeout(30000)
      });
      if (!response.ok) {
        const error = new Error("API 요청 실패: HTTP " + response.status);
        if (response.status === 408 || response.status === 429 || response.status >= 500) throw error;
        throw Object.assign(error, { permanent:true });
      }
      const payload = await response.json();
      const header = payload?.header ?? payload?.response?.header;
      const resultCode = String(header?.resultCode ?? header?.result_code ?? "00");
      if (resultCode !== "00" && resultCode !== "0000") {
        throw Object.assign(
          new Error("API 응답 오류 " + resultCode + ": " + (header?.resultMsg ?? header?.result_msg ?? "공공데이터 API 오류")),
          { permanent:true }
        );
      }
      return payload;
    } catch (error) {
      lastError = error;
      console.warn("API 요청 재시도 " + (attempt + 1) + "/" + attempts + ": " + (error instanceof Error ? error.message : String(error)));
      if (error?.permanent) break;
      if (attempt + 1 < attempts) await sleep(Math.min(5000, 500 * (2 ** Math.min(attempt, 4))));
    }
  }
  throw lastError ?? new Error("모든 공공데이터 API 요청 실패");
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
    if (page === 1 || page % 10 === 0 || all.length >= totalCount) console.log(`의약품 허가정보 진행: ${all.length}/${totalCount}건 (페이지 ${page})`);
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
      if (page === 1 || page % 10 === 0 || all.length >= totalCount) console.log(`e약은요 진행: ${all.length}/${totalCount}건 (페이지 ${page})`);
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
async function collectDur() {
  const base = "https://apis.data.go.kr/1471000/DURPrdlstInfoService03/";
  const operations = [
    { operation:"getUsjntTabooInfoList03", typeName:"병용금기", group:"interaction" },
    { operation:"getSpcifyAgrdeTabooInfoList03", typeName:"특정연령대금기", group:"caution" },
    { operation:"getPwnmTabooInfoList03", typeName:"임부금기", group:"caution" },
    { operation:"getCpctyAtentInfoList03", typeName:"용량주의", group:"caution" },
    { operation:"getMdctnPdAtentInfoList03", typeName:"투여기간주의", group:"caution" },
    { operation:"getOdsnAtentInfoList03", typeName:"노인주의", group:"caution" },
    { operation:"getEfcyDplctInfoList03", typeName:"효능군중복", group:"caution" },
    { operation:"getSeobangjeongPartitnAtentInfoList03", typeName:"분할주의", group:"caution" }
  ];
  const categoryResults = [];
  const pageSize = 500;
  const maxPages = 2000;
  const currentDrugData = JSON.parse(await fs.readFile(path.join(dataDir, "drugs.json"), "utf8"));
  const catalogCodes = new Set((currentDrugData.items || []).map(item => String(item.itemCode || "").trim()).filter(Boolean));
  const durByCode = new Map();
  let sourceRecordCount = 0;
  function addDur(itemCode, group, detail) {
    if (!itemCode || !catalogCodes.has(itemCode)) return;
    if (!durByCode.has(itemCode)) durByCode.set(itemCode, { itemCode, interactions: [], cautions: [] });
    const bucket = durByCode.get(itemCode)[group === "interaction" ? "interactions" : "cautions"];
    const key = JSON.stringify(detail);
    if (!bucket.some(item => JSON.stringify(item) === key)) bucket.push(detail);
  }
  for (const operation of operations) {
    let pageCount = 0;
    let totalCount = Infinity;
    try {
      for (let page = 1; page <= maxPages && pageCount < totalCount; page++) {
        const url = new URL(operation.operation, base);
        url.search = new URLSearchParams({
          pageNo:String(page), numOfRows:String(pageSize), type:"json", typeName:operation.typeName
        }).toString();
        const payload = await fetchJson(url);
        const body = payload?.body ?? payload?.response?.body ?? payload;
        const total = Number(body?.totalCount ?? body?.total_count ?? 0);
        if (Number.isFinite(total)) totalCount = total;
        const records = findItems(payload);
        if (!records.length) break;
        sourceRecordCount += records.length;
        for (const record of records) {
          const itemCode = pick(record, ["ITEM_SEQ", "itemSeq", "item_seq"]);
          const itemName = pick(record, ["ITEM_NAME", "itemName", "item_name"]);
          const otherCode = pick(record, ["MIXTURE_ITEM_SEQ", "mixtureItemSeq"]);
          const otherName = pick(record, ["MIXTURE_ITEM_NAME", "mixtureItemName"]);
          const ingredient = pick(record, ["INGR_KOR_NAME", "INGR_NAME", "ingrKorName", "ingrName", "MAIN_INGR", "mainIngr"]);
          const reason = pick(record, ["PROHBT_CONTENT", "prohbtContent", "REMARK", "remark"]);
          if (operation.group === "interaction") {
            addDur(itemCode, "interaction", { otherItemCode:otherCode, otherItemName:otherName, ingredient, reason, type:operation.typeName });
            addDur(otherCode, "interaction", { otherItemCode:itemCode, otherItemName:itemName, ingredient, reason, type:operation.typeName });
          } else {
            addDur(itemCode, "caution", { type:operation.typeName, ingredient, reason });
          }
        }
        pageCount += records.length;
        if (page === 1 || page % 10 === 0 || pageCount >= totalCount) console.log(`${operation.typeName} 진행: ${pageCount}/${totalCount}건 (페이지 ${page})`);
        if (records.length < pageSize) break;
        await sleep(250);
      }
      if (pageCount < totalCount) {
        throw new Error("수집 미완료: " + pageCount + "/" + totalCount + "건 (페이지 상한 " + maxPages + ")");
      }
      categoryResults.push({ type:operation.typeName, count:pageCount, totalCount, ok:true });
      console.log(operation.typeName + ": collected " + pageCount + " records");
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      categoryResults.push({ type:operation.typeName, count:pageCount, totalCount:Number.isFinite(totalCount) ? totalCount : null, ok:false, error:message });
      console.warn(operation.typeName + " collection failed: " + message);
    }
  }
  if (!sourceRecordCount || categoryResults.some(item => !item.ok)) {
    const failed = categoryResults.filter(item => !item.ok).map(item => item.type + ": " + item.count + "/" + (item.totalCount ?? "확인 불가")).join("; ");
    throw new Error("DUR 전체 수집이 완료되지 않아 기존 dur.json을 유지했습니다. " + (failed || "DUR API에서 한 건도 수집하지 못했습니다."));
  }
  // Keep each medicine's DUR detail in a small shard. This avoids a single
  // enormous JSON file and lets the browser fetch only the selected medicine's shard.
  const updatedAt = new Date().toISOString();
  const shardGroups = new Map();
  for (const record of durByCode.values()) {
    const prefix = String(record.itemCode).slice(0, 3);
    if (!shardGroups.has(prefix)) shardGroups.set(prefix, []);
    shardGroups.get(prefix).push(record);
  }
  const shardDir = path.join(dataDir, "dur");
  const nextDir = path.join(dataDir, "dur-next");
  const backupDir = path.join(dataDir, "dur-previous");
  await fs.rm(nextDir, { recursive:true, force:true });
  await fs.mkdir(nextDir, { recursive:true });
  for (const [prefix, records] of shardGroups) {
    await fs.writeFile(path.join(nextDir, prefix + ".json"), JSON.stringify({
      source:"식품의약품안전처 DUR",
      updatedAt,
      count:records.length,
      items:records
    }) + "\n");
  }
  await fs.rm(backupDir, { recursive:true, force:true });
  let hadPrevious = false;
  try {
    await fs.rename(shardDir, backupDir);
    hadPrevious = true;
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
  try {
    await fs.rename(nextDir, shardDir);
  } catch (error) {
    if (hadPrevious) await fs.rename(backupDir, shardDir);
    throw error;
  }
  if (hadPrevious) await fs.rm(backupDir, { recursive:true, force:true });
  await fs.writeFile(path.join(dataDir, "dur-index.json"), JSON.stringify({
    source:"식품의약품안전처 DUR",
    updatedAt,
    sourceRecordCount,
    matchedItemCount:durByCode.size,
    shardCount:shardGroups.size,
    prefixes:[...shardGroups.keys()].sort(),
    categoryResults
  }, null, 2) + "\n");
  await fs.writeFile(path.join(dataDir, "dur.json"), JSON.stringify({
    source:"식품의약품안전처 DUR",
    updatedAt,
    count:sourceRecordCount,
    matchedItemCount:durByCode.size,
    shardCount:shardGroups.size,
    categoryResults,
    items:[]
  }, null, 2) + "\n");
  console.log("Saved " + sourceRecordCount + " source DUR records in " + shardGroups.size + " shards for " + durByCode.size + " catalog medicines");
}
await collectDur();
