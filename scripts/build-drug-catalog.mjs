import fs from "node:fs/promises";
import path from "node:path";
const dataDir = path.join(process.cwd(), "public", "data");
const [drugData, easyData, durData] = await Promise.all([
  fs.readFile(path.join(dataDir, "drugs.json"), "utf8").then(JSON.parse),
  fs.readFile(path.join(dataDir, "eyak.json"), "utf8").then(JSON.parse).catch(() => ({ items: [] })),
  fs.readFile(path.join(dataDir, "dur.json"), "utf8").then(JSON.parse).catch(() => ({ items: [] }))
]);
const pick = (record, keys) => {
  for (const key of keys) {
    const value = record?.[key];
    if (value !== undefined && value !== null && String(value).trim()) return String(value).trim();
  }
  return "";
};
const detailByCode = new Map();
for (const record of Array.isArray(easyData.items) ? easyData.items : []) {
  const itemCode = pick(record, ["itemSeq", "ITEM_SEQ", "item_seq"]);
  if (!itemCode) continue;
  const warning = pick(record, ["atpnWarnQesitm", "ATPN_WARN_QESITM", "atpn_warn_qesitm"]);
  const precaution = pick(record, ["atpnQesitm", "ATPN_QESITM", "atpn_qesitm"]);
  detailByCode.set(itemCode, {
    efficacy: pick(record, ["efcyQesitm", "EFCY_QESITM", "efcy_qesitm"]),
    usage: pick(record, ["useMethodQesitm", "USE_METHOD_QESITM", "use_method_qesitm"]),
    warnings: [warning, precaution].filter(Boolean).join("\n"),
    precautions: precaution,
    interactions: pick(record, ["intrcQesitm", "INTRC_QESITM", "intrc_qesitm"]),
    adverseEffects: pick(record, ["seQesitm", "SE_QESITM", "se_qesitm"]),
    storage: pick(record, ["depositMethodQesitm", "DEPOSIT_METHOD_QESITM", "deposit_method_qesitm"]),
    openDate: pick(record, ["openDe", "OPEN_DE", "open_de"]),
    updateDate: pick(record, ["updateDe", "UPDATE_DE", "update_de"])
  });
}
const durByCode = new Map();
for (const record of Array.isArray(durData.items) ? durData.items : []) {
  const itemCode = pick(record, ["itemCode", "ITEM_SEQ", "itemSeq", "item_seq", "item_seq_no"]);
  if (!itemCode) continue;
  const grouped = { interaction: [], caution: [] };
  if (Array.isArray(record.interactions) || Array.isArray(record.cautions)) {
    for (const relation of Array.isArray(record.interactions) ? record.interactions : []) {
      const otherDrug = pick(relation, ["otherItemName", "MIXTURE_ITEM_NAME"]);
      const ingredient = pick(relation, ["ingredient", "INGR_KOR_NAME", "INGR_NAME"]);
      const reason = pick(relation, ["reason", "PROHBT_CONTENT", "REMARK"]);
      grouped.interaction.push([otherDrug ? "병용금기 상대 품목: " + otherDrug : "병용금기", ingredient ? "대상 성분: " + ingredient : "", reason ? "내용: " + reason : ""].filter(Boolean).join(String.fromCharCode(10)));
    }
    for (const caution of Array.isArray(record.cautions) ? record.cautions : []) {
      const ingredient = pick(caution, ["ingredient", "INGR_KOR_NAME", "INGR_NAME"]);
      const reason = pick(caution, ["reason", "PROHBT_CONTENT", "REMARK"]);
      grouped.caution.push([pick(caution, ["type", "_durType"]) || "복용 주의", ingredient ? "대상 성분: " + ingredient : "", reason ? "내용: " + reason : ""].filter(Boolean).join(String.fromCharCode(10)));
    }
  } else {
    const group = record._durGroup || (record._durType === "병용금기" ? "interaction" : "caution");
    const otherDrug = pick(record, ["MIXTURE_ITEM_NAME", "mixtureItemName", "MIXTURE_INGR_KOR_NAME", "mixtureIngrKorName"]);
    const ingredient = pick(record, ["INGR_KOR_NAME", "ingrKorName", "MAIN_INGR", "mainIngr"]);
    const reason = pick(record, ["PROHBT_CONTENT", "prohbtContent", "REMARK", "remark"]);
    const title = group === "interaction" ? (otherDrug ? "병용금기 상대 품목: " + otherDrug : "병용금기") : (record._durType || "복용 주의");
    grouped[group === "interaction" ? "interaction" : "caution"].push([title, ingredient ? "대상 성분: " + ingredient : "", reason ? "내용: " + reason : ""].filter(Boolean).join(String.fromCharCode(10)));
  }
  durByCode.set(itemCode, grouped);
}
const sourceItems = Array.isArray(drugData.items) ? drugData.items : [];
const items = sourceItems.map(record => {
  const itemCode = pick(record, ["itemCode", "itemSeq", "ITEM_SEQ", "item_seq"]);
  const detail = detailByCode.get(itemCode) || {};
  const item = {
    name: pick(record, ["name", "itemName", "ITEM_NAME", "item_name"]),
    ingredient: pick(record, ["ingredient", "main_item_ingr", "MAIN_ITEM_INGR", "item_ingr_name", "ITEM_INGR_NAME"]),
    company: pick(record, ["company", "entpName", "ENTP_NAME", "entp_name"]),
    itemCode,
    efficacy: String(record.efficacy || "").trim() || detail.efficacy || "",
    usage: String(record.usage || "").trim() || detail.usage || "",
    warnings: String(record.warnings || "").trim() || detail.warnings || "",
    precautions: String(record.precautions || "").trim() || detail.precautions || "",
    interactions: String(record.interactions || "").trim() || detail.interactions || "",
    adverseEffects: String(record.adverseEffects || "").trim() || detail.adverseEffects || "",
    storage: String(record.storage || "").trim() || detail.storage || "",
    openDate: String(record.openDate || "").trim() || detail.openDate || "",
    updateDate: String(record.updateDate || "").trim() || detail.updateDate || "",
    durInteractions: (durByCode.get(itemCode)?.interaction || []).join("\n\n"),
    durCautions: (durByCode.get(itemCode)?.caution || []).join("\n\n"),
    source: record.source || "식품의약품안전처 의약품 허가정보"
  };
  return Object.fromEntries(Object.entries(item).filter(([, value]) => value !== ""));
}).filter(item => item.name && item.itemCode);
const unique = [...new Map(items.map(item => [item.itemCode, item])).values()];
unique.sort((a, b) => a.name.localeCompare(b.name, "ko-KR"));
const output = {
  source: "식품의약품안전처 의약품 제품 허가정보 + 의약품개요정보(e약은요)",
  updatedAt: drugData.updatedAt || easyData.updatedAt || null,
  count: unique.length,
  detailCount: unique.filter(item => item.efficacy || item.usage || item.warnings || item.precautions).length,
  durRecordCount: Array.isArray(durData.items) ? durData.items.length : 0,
  items: unique
};
await fs.writeFile(path.join(dataDir, "drug-catalog.json"), JSON.stringify(output) + "\n");
console.log("Built static medicine catalog: " + unique.length + " products, " + output.detailCount + " with detail fields.");
