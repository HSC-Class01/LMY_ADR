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
        const term = String(value || "").trim().replace(/\s+/g, " ").slice(0, 100);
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
  let mode = String((e && e.parameter && e.parameter.mode) || "auto");
  const callback = String((e && e.parameter && e.parameter.callback) || "");
  try {
    if (mode === "terms") return jsonOutput({count:getSharedTerms().length, terms:getSharedTerms()}, callback);
    if (!q) throw new Error("검색어를 입력해 주세요.");
    let apiQuery = q;
    let requiredIngredient = "";
    if (mode === "auto") {
      const compact = value => String(value || "").toLocaleLowerCase("ko-KR").replace(/[\s·.,()_-]/g, "");
      const normalized = compact(q);
      const shared = getSharedTerms();
      const exact = shared.find(item => compact(item.term) === normalized);
      // 일반 표현·동의어를 식약처 효능·효과 검색어로 정규화합니다.
      const aliases = {
        // 증상 표현과 표준 검색어를 연결합니다. 진단이나 처방을 의미하지는 않습니다.
        "어지럼증":"어지러움", "어지럼":"어지러움", "현기증":"어지러움", "핑도는느낌":"어지러움", "빙빙도는느낌":"어지러움",
        "토함":"구토", "토했어요":"구토", "토할것같음":"구역", "토할것같아요":"구역",
        "메스꺼움":"구역", "울렁거림":"구역", "속이울렁거림":"구역", "오심":"구역", "구역질":"구역",
        "열":"발열", "열남":"발열", "몸살":"감기", "목아픔":"인후통", "목통증":"인후통", "목이아픔":"인후통",
        "콧물":"비염", "코막힘":"비염", "코가막힘":"비염", "재채기":"비염", "코감기":"비염",
        "속쓰림":"위염", "속이쓰림":"위염", "배탈":"소화불량", "배아픔":"복통", "배가아픔":"복통",
        "기관지천식":"천식", "알레르기성비염":"알레르기비염",
        "류마티양관절염":"류마티스관절염", "류마티스성관절염":"류마티스관절염", "퇴행성관절염":"골관절염",
        "혈당":"당뇨병", "당뇨":"당뇨병"
      };
      const diseases = ["천식","알레르기비염","비염","위염","위궤양","십이지장궤양","역류성식도염","류마티스관절염","골관절염","고혈압","당뇨병","편두통","관절염"];
      const symptoms = ["두통","편두통","발열","복통","근육통","인후통","기침","가래","콧물","코막힘","재채기","비염","소화불량","위염","속쓰림","설사","변비","구역","구토","어지러움","발진","가려움","알레르기","두드러기","관절통","치통","생리통","멀미","불면","피로","해열","감기","천식","위궤양","십이지장궤양","역류성식도염","류마티스관절염","골관절염","고혈압","당뇨병","알레르기비염","관절염"];
      const drugClasses = {
        "해열진통제":"해열", "진통제":"통증", "해열제":"해열", "해열소염진통제":"해열",
        "소염진통제":"염증", "비스테로이드성소염진통제":"염증", "NSAIDs":"염증",
        "항히스타민제":"알레르기", "알레르기약":"알레르기", "항알레르기약":"알레르기",
        "기침약":"기침", "진해제":"기침", "진해거담제":"기침", "거담제":"가래",
        "소화제":"소화불량", "제산제":"속쓰림", "위장약":"소화불량",
        "멀미약":"멀미", "수면제":"불면", "진정제":"불면"
      };
      const ingredients = ["이부프로펜","아세트아미노펜","아스피린","나프록센","덱시부프로펜","로라타딘","세티리진","펙소페나딘","파모티딘","오메프라졸","판토프라졸","암브록솔","아세틸시스테인","살리실산","레바미피드","돔페리돈"];
      const brands = {"타이레놀":"아세트아미노펜","부루펜":"이부프로펜","애드빌":"이부프로펜","탁센":"나프록센"};
      const aliasKey = Object.keys(aliases).find(term => normalized === compact(term));
      const normalizedQuery = aliasKey ? aliases[aliasKey] : q;
      const normalizedSearch = compact(normalizedQuery);
      const drugClass = Object.keys(drugClasses).find(term => normalized.includes(compact(term)));
      const symptom = symptoms.find(term => normalizedSearch.includes(compact(term))) || (drugClass ? drugClasses[drugClass] : "");
      const disease = diseases.find(term => normalizedSearch.includes(compact(term)));
      const brand = Object.keys(brands).find(term => normalized.includes(compact(term)));
      const ingredient = ingredients.find(term => normalized.includes(compact(term))) ||
        shared.find(item => item.mode === "ingredient" && normalized.includes(compact(item.term)))?.term;
      // 기본 의약품 사전의 정확한 분류를 공용 사전보다 우선합니다.
      // 과거 검색에서 같은 용어가 제품명(name)으로 저장되어 성분 검색을 덮어쓰는 문제를 방지합니다.
      if (symptom || disease || drugClass) {
        mode = "symptom";
        apiQuery = symptom || disease || normalizedQuery;
        requiredIngredient = ingredient || (brand ? brands[brand] : "");
      } else if (ingredient) {
        mode = "ingredient";
        apiQuery = ingredient;
      } else if (brand) {
        mode = "name";
        apiQuery = brand;
      } else if (exact) {
        mode = exact.mode;
        apiQuery = exact.term;
      } else {
        mode = "name";
        apiQuery = q;
      }
    }
    if (!["symptom", "name", "ingredient", "detail"].includes(mode)) throw new Error("지원하지 않는 검색 방식입니다.");

    // 의약품 제품 허가정보 API의 item_ingr_name은 영문 주성분명으로 조회해야 합니다.
    // 한글 검색어를 그대로 보내면 정상 응답이어도 검색 건수가 0건이 될 수 있습니다.
    if (mode === "ingredient") {
      const ingredientEnglishNames = {
        "아세트아미노펜": "Acetaminophen",
        "이부프로펜": "Ibuprofen",
        "나프록센": "Naproxen",
        "아스피린": "Aspirin",
        "덱시부프로펜": "Dexibuprofen",
        "로라타딘": "Loratadine",
        "세티리진": "Cetirizine",
        "펙소페나딘": "Fexofenadine",
        "파모티딘": "Famotidine",
        "오메프라졸": "Omeprazole",
        "판토프라졸": "Pantoprazole",
        "암브록솔": "Ambroxol",
        "아세틸시스테인": "Acetylcysteine",
        "돔페리돈": "Domperidone"
      };
      const compactIngredient = value => String(value || "").toLocaleLowerCase("ko-KR").replace(/[\\s·.,()_-]/g, "");
      const englishEntry = Object.entries(ingredientEnglishNames).find(([k]) => compactIngredient(k) === compactIngredient(apiQuery));
      apiQuery = englishEntry ? englishEntry[1] : apiQuery;
    }

    const props = PropertiesService.getScriptProperties();
    const keys = ["MFDS_API_KEY", "DATA_GO_KR_API_KEY", "DATA_GO_KR_API_KEY2", "DATA_GO_KR_API_KEY3"]
      .map(k => props.getProperty(k)).filter(Boolean);
    if (!keys.length) throw new Error("Apps Script 설정에 공공데이터 API 키가 없습니다.");

    const params = { pageNo: "1", numOfRows: mode === "detail" ? "10" : "30", type: "json" };
    let endpoint = EASY_API;
    if (mode === "detail") params.itemSeq = q;
    else if (mode === "symptom") params.efcyQesitm = apiQuery;
    else if (mode === "name") params.itemName = apiQuery;
    else { endpoint = PRODUCT_API; params.item_ingr_name = apiQuery; }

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

    // e약은요 응답과 제품허가 상세 문서를 함께 조회합니다.
    // Service08 외에 문서 필드(EE_DOC_DATA/UD_DOC_DATA/NB_DOC_DATA)가 확인된 Service07도 보완 조회합니다.
    if (mode === "detail") {
      const detailEndpoints = [
        "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnDtlInq08",
        "https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService07/getDrugPrdtPrmsnDtlInq06"
      ];
      const detailRecords = [];
      let detailErrors = [];
      detailEndpoints.forEach(detailEndpoint => {
        let found = null;
        for (const key of keys) {
          try {
            const detailParams = {pageNo:"1", numOfRows:"10", type:"json", item_seq:q, serviceKey:key};
            const detailQuery = Object.keys(detailParams).map(k => encodeURIComponent(k) + "=" + encodeURIComponent(detailParams[k])).join("&");
            const detailResponse = UrlFetchApp.fetch(detailEndpoint + "?" + detailQuery, {muteHttpExceptions:true});
            if (detailResponse.getResponseCode() < 200 || detailResponse.getResponseCode() >= 300) {
              detailErrors.push(detailEndpoint + " HTTP " + detailResponse.getResponseCode());
              continue;
            }
            const detailPayload = JSON.parse(detailResponse.getContentText());
            const detailHeader = detailPayload.header || (detailPayload.response && detailPayload.response.header) || {};
            const detailCode = String(detailHeader.resultCode || detailHeader.result_code || "00");
            if (detailCode !== "00" && detailCode !== "0000") {
              detailErrors.push(detailHeader.resultMsg || detailHeader.result_msg || ("응답 오류 " + detailCode));
              continue;
            }
            const detailBody = detailPayload.body || (detailPayload.response && detailPayload.response.body) || detailPayload;
            let detailRaw = detailBody.items && (detailBody.items.item || detailBody.items) || detailBody.item || [];
            if (!Array.isArray(detailRaw)) detailRaw = detailRaw ? [detailRaw] : [];
            found = detailRaw.find(item => String(item.item_seq || item.ITEM_SEQ || item.itemSeq || "") === String(q)) || null;
            if (found) break;
          } catch (detailError) {
            detailErrors.push(String(detailError && detailError.message || detailError));
          }
        }
        if (found) detailRecords.push(found);
      });
      if (detailRecords.length) {
        const baseRecord = raw.find(item => String(item.itemSeq || item.ITEM_SEQ || item.item_seq || "") === String(q)) || raw[0] || {};
        const merged = {...baseRecord};
        // 뒤에서 조회한 상세 문서가 기존 빈 필드를 채우도록 병합합니다. 빈 값은 덮어쓰지 않습니다.
        detailRecords.forEach(record => {
          Object.keys(record).forEach(key => {
            if (record[key] !== undefined && record[key] !== null && String(record[key]).trim() !== "") merged[key] = record[key];
          });
        });
        raw = [merged];
      } else if (!raw.length && detailErrors.length) {
        throw new Error("제품 허가 상세정보를 조회하지 못했습니다: " + detailErrors.slice(0,2).join(" / "));
      }
    }
    // 선택 품목의 DUR 정보를 조회합니다. 병용금기 및 복용 관련 주의 유형은 공식 DUR API에서 별도 조회합니다.
    let durInteractions = [];
    let durCautions = [];
    if (mode === "detail") {
      const durEndpoint = "https://apis.data.go.kr/1471000/DURPrdlstInfoService03/";
      const durOperations = [
        {operation:"getUsjntTabooInfoList", typeName:"병용금기", group:"interaction"},
        {operation:"getSpcifyAgrdeTabooInfoList", typeName:"특정연령대금기", group:"caution"},
        {operation:"getPwnmTabooInfoList", typeName:"임부금기", group:"caution"},
        {operation:"getCpctyAtpnInfoList", typeName:"용량주의", group:"caution"},
        {operation:"getMdctnPdAtpnInfoList", typeName:"투여기간주의", group:"caution"},
        {operation:"getOdsnAtentInfoList", typeName:"노인주의", group:"caution"},
        {operation:"getEfcyDplctInfoList", typeName:"효능군중복", group:"caution"},
        {operation:"getSeobangjeongPartitnAtentInfoList", typeName:"분할주의", group:"caution"}
      ];
      durOperations.forEach(operation => {
        let records = [];
        for (const key of keys) {
          try {
            const durParams = {pageNo:"1", numOfRows:"100", type:"json", itemSeq:q, typeName:operation.typeName, serviceKey:key};
            const durQuery = Object.keys(durParams).map(k => encodeURIComponent(k) + "=" + encodeURIComponent(durParams[k])).join("&");
            const durResponse = UrlFetchApp.fetch(durEndpoint + operation.operation + "?" + durQuery, {muteHttpExceptions:true});
            if (durResponse.getResponseCode() < 200 || durResponse.getResponseCode() >= 300) continue;
            const durPayload = JSON.parse(durResponse.getContentText());
            const durHeader = durPayload.header || (durPayload.response && durPayload.response.header) || {};
            const durCode = String(durHeader.resultCode || durHeader.result_code || "00");
            if (durCode !== "00" && durCode !== "0000") continue;
            const durBody = durPayload.body || (durPayload.response && durPayload.response.body) || durPayload;
            let list = durBody.items && (durBody.items.item || durBody.items) || durBody.item || [];
            if (!Array.isArray(list)) list = list ? [list] : [];
            records = list.filter(record => {
              const seq = String(record.ITEM_SEQ || record.itemSeq || record.item_seq || "");
              return !seq || seq === String(q);
            });
            break;
          } catch (durError) {}
        }
        const summaries = records.map(record => {
          const getField = names => {
            for (const name of names) if (record[name] !== undefined && record[name] !== null && String(record[name]).trim()) return String(record[name]).trim();
            return "";
          };
          const otherDrug = getField(["MIXTURE_ITEM_NAME","mixtureItemName","MIXTURE_INGR_KOR_NAME","mixtureIngrKorName"]);
          const ingredient = getField(["INGR_KOR_NAME","ingrKorName","MAIN_INGR","mainIngr"]);
          const reason = getField(["PROHBT_CONTENT","prohbtContent","REMARK","remark"]);
          const title = operation.group === "interaction" ? (otherDrug ? "병용금기 상대 품목: " + otherDrug : "병용금기") : operation.typeName;
          return [title, ingredient ? "대상 성분: " + ingredient : "", reason ? "내용: " + reason : ""].filter(Boolean).join("\n");
        }).filter(Boolean);
        if (operation.group === "interaction") durInteractions = durInteractions.concat(summaries);
        else durCautions = durCautions.concat(summaries);
      });
    }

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
      usage:get(o,["useMethodQesitm","USE_METHOD_QESITM","use_method_qesitm","UD_DOC_DATA","ud_doc_data"]),
      warnings:get(o,["atpnWarnQesitm","ATPN_WARN_QESITM","atpn_warn_qesitm"]),
      precautions:[get(o,["atpnQesitm","ATPN_QESITM","atpn_qesitm"]),get(o,["NB_DOC_DATA","nb_doc_data"])].filter(Boolean).join("\n"),
      interactions:get(o,["intrcQesitm","INTRC_QESITM","intrc_qesitm","INTRC_DOC_DATA","intrc_doc_data","INTRC_DOC","intrc_doc"]),
      durInteractions:mode === "detail" ? durInteractions.join("\n\n") : "",
      durCautions:mode === "detail" ? durCautions.join("\n\n") : "",
      adverseEffects:get(o,["seQesitm","SE_QESITM","se_qesitm","SE_DOC_DATA","se_doc_data"]),
      storage:get(o,["depositMethodQesitm","DEPOSIT_METHOD_QESITM","deposit_method_qesitm","STORAGE_METHOD","storage_method"]),
      openDate:get(o,["openDe","OPEN_DE","open_de"]),
      updateDate:get(o,["updateDe","UPDATE_DE","update_de"]),
      source:mode === "ingredient" ? "식품의약품안전처 의약품 제품 허가정보" : "식품의약품안전처 의약품개요정보(e약은요)"
    })).filter(x => x.name);
    const filtered = requiredIngredient
      ? items.filter(item => String(item.ingredient || "").toLocaleLowerCase("ko-KR").includes(requiredIngredient.toLocaleLowerCase("ko-KR")))
      : items;
    const unique = Object.values(filtered.reduce((acc,x) => { acc[x.itemCode || x.name] = x; return acc; }, {})).slice(0,30);
    saveOfficialTerms(unique);
    return jsonOutput({query:q, mode:mode, count:unique.length, items:unique}, callback);
  } catch (err) {
    return jsonOutput({error:String(err && err.message || err)}, callback);
  }
}
