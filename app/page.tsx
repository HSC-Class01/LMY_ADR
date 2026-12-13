"use client";

import { useEffect, useRef, useState } from "react";
import AnalysisDashboard from "./analysis-dashboard";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
import {
  Activity, AlertTriangle, ArrowRight, BookOpen, CheckCircle2,
  ChevronRight, CircleHelp, Clock3, Database, FileText, HeartPulse,
  Pill, Search, ShieldAlert, Sparkles, X
} from "lucide-react";

type AdverseResult = { year: number; rank: number; name: string; originalName?: string; reports: number };

type SearchResult = {
  name?: string; ingredient?: string; company?: string; itemCode?: string;
  efficacy?: string; usage?: string; warnings?: string; precautions?: string; interactions?: string;
  adverseEffects?: string; storage?: string; openDate?: string; updateDate?: string;
  durInteractions?: string; durCautions?: string; source?: string;
};
type SearchMode = "auto" | "symptom" | "name" | "ingredient";

export default function Home() {
  const selectionRequest = useRef(0);
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [drugResults, setDrugResults] = useState<SearchResult[]>([]);
  const [ingredientProducts, setIngredientProducts] = useState<SearchResult[]>([]);
  const [searchMode, setSearchMode] = useState<SearchMode>("auto");
  const [error, setError] = useState("");
  const [searchCorrection, setSearchCorrection] = useState("");
  const [loading, setLoading] = useState(false);
  const [detailLoading, setDetailLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [statQuery, setStatQuery] = useState("");
  const [statType, setStatType] = useState<"symptom" | "class">("symptom");
  const [statResults, setStatResults] = useState<AdverseResult[]>([]);
  const [statNote, setStatNote] = useState("");
  const [statError, setStatError] = useState("");
  const [statLoading, setStatLoading] = useState(false);
  const [statSearched, setStatSearched] = useState(false);
  const DRUG_API_URL = process.env.NEXT_PUBLIC_DRUG_API_URL || "";
  const relatedSearches: Record<string, string[]> = {
    "이부프로펜": ["부루펜", "애드빌", "덱시부프로펜", "나프록센", "두통", "발열", "근육통"],
    "아세트아미노펜": ["타이레놀", "두통", "발열", "해열진통제"],
    "아스피린": ["두통", "해열진통제", "살리실산"],
    "타이레놀": ["아세트아미노펜", "두통", "발열", "해열진통제"],
    "부루펜": ["이부프로펜", "두통", "발열", "근육통"],
    "덱시부프로펜": ["이부프로펜", "두통", "발열", "근육통"],
    "나프록센": ["이부프로펜", "두통", "관절통", "근육통"],
    "두통": ["편두통", "긴장성 두통", "발열", "이부프로펜", "아세트아미노펜"],
    "편두통": ["두통", "구역", "빛 민감", "긴장성 두통"],
    "발열": ["해열", "두통", "감기", "아세트아미노펜", "이부프로펜"],
    "기침": ["가래", "인후통", "감기", "암브록솔", "아세틸시스테인"],
    "가래": ["기침", "기관지염", "암브록솔", "아세틸시스테인"],
    "인후통": ["기침", "감기", "발열"],
    "소화불량": ["속쓰림", "복통", "더부룩함", "오메프라졸", "파모티딘"],
    "콧물": ["코막힘", "재채기", "알레르기", "로라타딘", "세티리진"],
    "가려움": ["발진", "두드러기", "알레르기", "세티리진", "로라타딘"]
  };
  const relatedTerms = relatedSearches[query.trim()] || relatedSearches[query.trim().toLocaleLowerCase("ko-KR")] || [];

  useEffect(() => {
    if (!loading && (drugResults.length > 0 || error)) {
      document.getElementById("search-results")?.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  }, [loading, drugResults.length, error]);


  async function loadIngredientMatches(item: SearchResult) {
    const ingredient = String(item.ingredient || "").split(/[;,，；]/)[0].replace(/\d+(?:\.\d+)?\s*(mg|g|μg|mcg|㎎|㎍)?/gi, "").replace(/\s+/g, " ").trim();
    if (!ingredient || !DRUG_API_URL) { setIngredientProducts([]); return; }
    try {
      const data = await new Promise<{items?: SearchResult[]; error?: string}>((resolve, reject) => {
        const callbackName = `adrIngredient_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const script = document.createElement("script");
        const params = new URLSearchParams({mode:"ingredient", q:ingredient, callback:callbackName});
        const cleanup = () => { delete (window as any)[callbackName]; script.remove(); };
        (window as any)[callbackName] = (payload: {items?:SearchResult[];error?:string}) => { cleanup(); resolve(payload); };
        script.onerror = () => { cleanup(); reject(new Error("성분별 품목 정보를 불러오지 못했습니다.")); };
        script.src = `${DRUG_API_URL}${DRUG_API_URL.includes("?") ? "&" : "?"}${params.toString()}`;
        document.body.appendChild(script);
      });
      setIngredientProducts(Array.isArray(data.items) ? data.items : []);
    } catch { setIngredientProducts([]); }
  }

  async function loadDrugDetail(item: SearchResult) {
    const itemCode = item.itemCode;
    if (!itemCode || !DRUG_API_URL) return item;
    try {
      const data = await new Promise<{items?: SearchResult[]; error?: string}>((resolve, reject) => {
        const callbackName = `adrDetail_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const script = document.createElement("script");
        const params = new URLSearchParams({mode:"detail", q:String(itemCode), callback:callbackName});
        const cleanup = () => { delete (window as any)[callbackName]; script.remove(); };
        (window as any)[callbackName] = (payload: {items?:SearchResult[];error?:string}) => { cleanup(); resolve(payload); };
        script.onerror = () => { cleanup(); reject(new Error("상세 허가정보를 불러오지 못했습니다.")); };
        script.src = `${DRUG_API_URL}${DRUG_API_URL.includes("?") ? "&" : "?"}${params.toString()}`;
        document.body.appendChild(script);
      });
      // 상세 응답은 반드시 선택한 품목기준코드와 일치해야 합니다.
      // 코드가 없거나 다른 품목이면 첫 번째 결과를 대신 사용하지 않습니다.
      const detail = Array.isArray(data.items)
        ? data.items.find(x => String(x.itemCode || "").trim() === String(itemCode).trim())
        : undefined;
      if (!detail) return item;

      // 검색 결과에 이미 값이 있으면 상세 API의 빈 값/불완전한 값으로 덮어쓰지 않습니다.
      const merged: SearchResult = { ...item };
      for (const [key, value] of Object.entries(detail)) {
        if (["name", "company", "itemCode"].includes(key)) continue;
        const currentValue = (merged as any)[key];
        const hasCurrentValue = currentValue !== undefined && currentValue !== null && String(currentValue).trim() !== "";
        const hasDetailValue = value !== undefined && value !== null && String(value).trim() !== "";
        if (!hasCurrentValue && hasDetailValue) (merged as any)[key] = value;
      }
      return merged;
    } catch {
      return item;
    }
  }

  async function selectDrug(item: SearchResult) {
    const requestId = ++selectionRequest.current;
    setResult(item);
    setDetailLoading(true);
    setActiveTab("overview");
    try {
      const [detail] = await Promise.all([loadDrugDetail(item), loadIngredientMatches(item)]);
      // 사용자가 그 사이 다른 약을 선택했다면 이전 요청의 늦은 응답은 무시합니다.
      if (requestId === selectionRequest.current) setResult(detail);
    } finally {
      if (requestId === selectionRequest.current) setDetailLoading(false);
    }
  }

  async function searchDrug(value = query) {
    const originalTerm = value.trim();
    if (!originalTerm) return;
    const normalizeSearch = (text: string) => text.toLocaleLowerCase("ko-KR").replace(/[\s·.,()_-]/g, "");
    const compactTerm = normalizeSearch(originalTerm);
    if (!DRUG_API_URL) {
      setError("Google Apps Script API 주소가 아직 연결되지 않았습니다. 배포 후 주소를 등록해 주세요.");
      return;
    }
    let sharedTerms: Array<{term:string; mode:SearchMode}> = [];
    try {
      const shared = await new Promise<{terms?:Array<{term:string;mode:SearchMode}>}>((resolve, reject) => {
        const callbackName = `adrTerms_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const script = document.createElement("script");
        const params = new URLSearchParams({mode:"terms", q:"dictionary", callback:callbackName});
        const cleanup = () => { delete (window as any)[callbackName]; script.remove(); };
        (window as any)[callbackName] = (payload: {terms?:Array<{term:string;mode:SearchMode}>}) => { cleanup(); resolve(payload); };
        script.onerror = () => { cleanup(); reject(new Error("공용 검색 사전을 불러오지 못했습니다.")); };
        script.src = `${DRUG_API_URL}${DRUG_API_URL.includes("?") ? "&" : "?"}${params.toString()}`;
        document.body.appendChild(script);
      });
      sharedTerms = shared.terms ?? [];
    } catch { /* 공유 사전 조회가 실패해도 기본 검색은 계속 진행 */ }
    const knownTerms: Array<{ term: string; mode: SearchMode }> = [
      ...["이부프로펜","아세트아미노펜","아스피린","나프록센","덱시부프로펜","로라타딘","세티리진","펙소페나딘","파모티딘","오메프라졸","판토프라졸","암브록솔","아세틸시스테인","타이레놀","부루펜","애드빌","탁센","게보린","펜잘","판콜","판피린"].map(term => ({term, mode: term === "이부프로펜" || term === "아세트아미노펜" || term === "아스피린" || term === "나프록센" || term === "덱시부프로펜" || term === "로라타딘" || term === "세티리진" || term === "펙소페나딘" || term === "파모티딘" || term === "오메프라졸" || term === "판토프라졸" || term === "암브록솔" || term === "아세틸시스테인" ? "ingredient" as SearchMode : "name" as SearchMode })),
      ...["두통","발열","열","복통","근육통","인후통","기침","가래","콧물","코막힘","재채기","소화불량","속쓰림","설사","변비","구역","오심","구토","메스꺼움","어지러움","어지럼증","현기증","발진","가려움","알레르기","천식","비염","위염","위궤양","역류성식도염","류마티스 관절염","골관절염","고혈압","당뇨병","해열진통제","진통제","해열제","소염진통제","항히스타민제","기침약","진해거담제","거담제","소화제","제산제","위장약","멀미약"].map(term => ({term, mode:"symptom" as SearchMode})),
      ...sharedTerms
    ].filter((item, index, all) => all.findIndex(other => normalizeSearch(other.term) === normalizeSearch(item.term)) === index);
    const detectMode = (value: string): SearchMode => {
      const normalized = normalizeSearch(value);
      const exact = knownTerms.find(item => normalizeSearch(item.term) === normalized);
      if (exact) return exact.mode;
      const symptomTerms = ["두통","편두통","발열","열","복통","근육통","인후통","기침","가래","콧물","코막힘","재채기","소화불량","속쓰림","설사","변비","구역","오심","구토","메스꺼움","어지러움","어지럼증","현기증","발진","가려움","알레르기","두드러기","관절통","치통","생리통","멀미","불면","피로","해열","감기","천식","비염","위염","위궤양","역류성식도염","류마티스관절염","골관절염","고혈압","당뇨병","해열진통제","진통제","해열제","소염진통제","항히스타민제","기침약","진해거담제","거담제","소화제","제산제","위장약","멀미약"];
      if (symptomTerms.some(term => normalized === normalizeSearch(term) || normalized.includes(normalizeSearch(term)))) return "symptom";
      const ingredientTerms = ["이부프로펜","아세트아미노펜","아스피린","나프록센","덱시부프로펜","로라타딘","세티리진","펙소페나딘","파모티딘","오메프라졸","판토프라졸","암브록솔","아세틸시스테인","살리실산","레바미피드","돔페리돈"];
      if (ingredientTerms.some(term => normalized === normalizeSearch(term) || normalized.includes(normalizeSearch(term)))) return "ingredient";
      return "name";
    };
    const aliases: Record<string, string> = {
      "이브부루펜":"이부프로펜", "이브프로펜":"이부프로펜", "이부부루펜":"이부프로펜", "이부프로핀":"이부프로펜",
      "타이레놀ㄹ":"타이레놀", "아스피린ㄴ":"아스피린", "두통증":"두통", "발열증상":"발열",
      "소화불랴":"소화불량", "어지러움증":"어지러움", "어지럼증":"어지러움", "현기증":"어지러움",
      "토함":"구토", "메스꺼움":"구역", "울렁거림":"구역", "오심":"구역",
      "기관지천식":"천식", "류마티양관절염":"류마티스 관절염", "류마티스성관절염":"류마티스 관절염",
      "가래기침":"기침"
    };
    const distance = (a: string, b: string) => {
      const row = Array.from({length:b.length + 1}, (_,i) => i);
      for (let i=1;i<=a.length;i++) {
        let prev=row[0]; row[0]=i;
        for (let j=1;j<=b.length;j++) {
          const saved=row[j];
          row[j]=Math.min(row[j]+1,row[j-1]+1,prev+(a[i-1]===b[j-1]?0:1));
          prev=saved;
        }
      }
      return row[b.length];
    };
    const aliasTarget = aliases[compactTerm];
    // 증상명은 한 글자 차이로 뜻이 완전히 달라질 수 있어 자동 유사도 보정을 하지 않습니다.
    // 짧은 검색어(4글자 미만)도 오탐 방지를 위해 명시적 별칭 외에는 보정하지 않습니다.
    const fuzzyCandidates = knownTerms.filter(item => {
      const candidate=normalizeSearch(item.term);
      return item.mode !== "symptom" && compactTerm.length >= 4 &&
        candidate.length >= 4 && candidate !== compactTerm &&
        Math.abs(candidate.length-compactTerm.length)<=1 && distance(compactTerm,candidate)<=1;
    });
    const fuzzyTarget = !aliasTarget && fuzzyCandidates.length===1 ? fuzzyCandidates[0] : undefined;
    const corrected = aliasTarget || fuzzyTarget?.term;
    const term = corrected || originalTerm;
    const lookupMode: SearchMode = aliasTarget
      ? (knownTerms.find(item => item.term === aliasTarget)?.mode || detectMode(term))
      : fuzzyTarget?.mode || detectMode(term);
    setSearchCorrection(corrected && normalizeSearch(term)!==compactTerm ? `“${originalTerm}”을(를) “${term}”으로 보정해 ${lookupMode==="symptom"?"증상":"의약품"} 검색했어요.` : "");
    setQuery(term); if (lookupMode !== searchMode) setSearchMode(lookupMode); setLoading(true); setError(""); setResult(null); setDrugResults([]); setIngredientProducts([]);
    try {
      const requestSearch = (mode: string) => new Promise<{items?: SearchResult[]; error?: string}>((resolve, reject) => {
        const callbackName = `adrCallback_${Date.now()}_${Math.random().toString(36).slice(2)}`;
        const script = document.createElement("script");
        const params = new URLSearchParams({ mode, q: term, callback: callbackName });
        const cleanup = () => {
          delete (window as any)[callbackName];
          script.remove();
        };
        (window as any)[callbackName] = (payload: {items?: SearchResult[]; error?: string}) => {
          cleanup();
          resolve(payload);
        };
        script.onerror = () => { cleanup(); reject(new Error("Apps Script API에 연결하지 못했습니다. 배포 주소와 공개 설정을 확인해 주세요.")); };
        script.src = `${DRUG_API_URL}${DRUG_API_URL.includes("?") ? "&" : "?"}${params.toString()}`;
        document.body.appendChild(script);
      });
      let data = await requestSearch("auto");
      // 구버전 Apps Script가 auto 모드를 모를 때는 프론트에서 판별한 검색 방식으로 재시도
      if (data.error?.includes("지원하지 않는 검색 방식")) {
        data = await requestSearch(lookupMode);
      }
      if (data.error) throw new Error(data.error);
      const matches: SearchResult[] = Array.isArray(data.items) ? (data.items as SearchResult[]) : [];
      if (!matches.length) {
        throw new Error(lookupMode === "symptom"
          ? "해당 효능·효과 문구에서 검색 결과를 찾지 못했습니다. 다른 표현으로 검색해 보세요."
          : "검색 결과가 없습니다. 제품명이나 성분명을 다시 확인해 주세요.");
      }
      setDrugResults(matches); setResult(null); setIngredientProducts([]); setActiveTab("overview");
    } catch (e: any) {
      setError(e instanceof Error ? e.message : "검색 결과를 불러오지 못했습니다.");
    } finally { setLoading(false); }
  }

  async function searchAdverse(value = statQuery) {
    const term = value.trim();
    if (!term) return;
    setStatQuery(term); setStatSearched(true); setStatLoading(true); setStatError(""); setStatResults([]);
    try {
      const response = await fetch(`${BASE_PATH}/data/adr-search.json`);
      if (!response.ok) throw new Error("이상사례 통계 파일을 불러오지 못했습니다.");
      const data = await response.json();
      const normalized = (text: string) => text.toLocaleLowerCase("ko-KR").replace(/[\s·.,()_-]/g, "");
      const needle = normalized(term === "오심" ? "구역" : term);
      const matches = (data.items || []).filter((item: AdverseResult & { type: string }) =>
        item.type === statType && (normalized(item.name).includes(needle) || normalized(item.originalName || "").includes(needle))
      );
      setStatResults(matches);
      setStatNote("이 수치는 이상사례 보고 건수이며 약물과 증상 사이의 인과관계가 확정된 부작용 건수 또는 발생률을 의미하지 않습니다. 현재 자료는 연도별 상위 10개 항목만 포함합니다.");
    } catch (e: any) { setStatError(e instanceof Error ? e.message : "통계 검색에 실패했습니다."); }
    finally { setStatLoading(false); }
  }

  const tabs = [
    ["overview", "핵심 정보"],
    ["adverse", "이상사례"],
    ["interaction", "상호작용"],
    ["caution", "복용 주의"],
  ];

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><Activity size={19} /></span><span>ADR<span className="brand-light"> INSIGHT</span></span></a>
        <div className="top-meta"><span className="live-dot" /> 공식 공공데이터 기반 의약품 안전정보</div>
        <a className="source-link" href="https://nedrug.mfds.go.kr/bbs/2" target="_blank" rel="noreferrer">공식 출처 <ArrowRight size={14} /></a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={14} /> DRUG SAFETY INTELLIGENCE</div>
          <h1>약을 찾을 때,<br /><em>안전정보까지</em> 한눈에.</h1>
          <p>증상·의약품명·성분명을 한 번에 검색하고,<br className="desktop-break" /> 효능과 복용 주의사항을 공식 자료로 확인하세요.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <div className="pill-visual"><Pill size={56} strokeWidth={1.15} /></div>
          <div className="orbit-label label-a"><ShieldAlert size={15} /> 안전성 정보</div>
          <div className="orbit-label label-b"><Activity size={15} /> 이상사례 패턴</div>
        </div>
      </section>

      <section className="search-section unified-search">
        <div className="search-heading"><div><span className="section-kicker">MEDICINE FINDER</span><h2>증상이나 의약품을 검색하세요</h2></div><span className="search-hint">검색할 때 식약처 API 실시간 조회</span></div>
        <div className="unified-search-intro"><span className="auto-search-badge"><Sparkles size={13}/> 자동 검색</span><span>의약품명 · 성분명 · 증상을 입력하면 검색 유형을 자동으로 판별합니다.</span></div>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); searchDrug(); }}>
          <Search size={21} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예: 타이레놀, 이부프로펜, 아세트아미노펜, 두통, 발열" aria-label="의약품 검색" />
          {query && <button type="button" className="clear-btn" onClick={() => { setQuery(""); setResult(null); setDrugResults([]); setError(""); }} aria-label="검색어 지우기"><X size={17} /></button>}
          <button className="search-button" disabled={loading || !query.trim()}>{loading ? "검색 중..." : "검색하기"} <ArrowRight size={17} /></button>
        </form>
        <div className="popular"><span>빠른 검색</span>{["두통", "구토", "어지럼증", "천식", "해열진통제", "타이레놀"].map((term) => <button key={term} onClick={() => { setQuery(term); searchDrug(term); }}>{term}</button>)}</div>
        {searchCorrection && <p className="search-data-note" role="status">{searchCorrection}</p>}
        {relatedTerms.length > 0 && <div className="popular related-searches"><span>연관 검색어</span>{relatedTerms.map((term) => <button key={term} type="button" onClick={() => { setQuery(term); const mode: SearchMode = ["두통","편두통","긴장성 두통","발열","해열","감기","근육통","기침","가래","인후통","소화불량","속쓰림","복통","콧물","코막힘","재채기","알레르기","가려움","발진","두드러기"].includes(term) ? "symptom" : ["이부프로펜","아세트아미노펜","덱시부프로펜","나프록센","살리실산","암브록솔","아세틸시스테인","오메프라졸","파모티딘","로라타딘","세티리진"].includes(term) ? "ingredient" : "name"; setSearchMode(mode); searchDrug(term); }}>{term}</button>)}</div>}
        <p className="search-data-note">증상 검색은 식약처 허가 효능·효과 문구와 일치하는 품목을 찾습니다. 이상사례 보고 건수는 약효나 개인별 적합성을 의미하지 않습니다.</p>
      </section>

      <div id="search-results">
      {result && <section className="results-panel">
        <div className="result-title"><div><span className="section-kicker">DRUG PROFILE</span><h2>{result.name || query}</h2><p>{standardizeMedicalTerms(result.ingredient) || "성분 정보 미수록"} {result.company ? `· ${result.company}` : ""}</p></div><span className="verified"><CheckCircle2 size={15} /> 데이터 조회 결과</span></div>
        <nav className="tabs">{tabs.map(([id, label]) => <button key={id} className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)}>{label}</button>)}</nav>
        <div className="result-content">
          {activeTab === "overview" && <>
            <InfoBlock icon={<Sparkles />} title="한눈에 이해하기" text={detailLoading ? "상세 허가정보를 불러오는 중입니다. 잠시만 기다려 주세요." : makePlainSummary(result)} />
            <InfoBlock icon={<Pill />} title="효능·효과" text={detailLoading && !result.efficacy ? "효능·효과 정보를 불러오는 중입니다…" : cleanOfficialText(standardizeMedicalTerms(result.efficacy)) || "공식 데이터에 효능·효과 정보가 수록되어 있지 않습니다."} />
            <InfoBlock icon={<Clock3 />} title="용법·용량" text={detailLoading && !result.usage ? "용법·용량 정보를 불러오는 중입니다…" : cleanOfficialText(standardizeMedicalTerms(result.usage)) || "공식 데이터에 용법·용량 정보가 수록되어 있지 않습니다."} />
            <p className="detail-meta">업체: {result.company || "정보 없음"} · 품목기준코드: {result.itemCode || "정보 없음"}</p>
          </>}
          {activeTab === "adverse" && <>
            <InfoBlock icon={<Activity />} title="허가사항에 기재된 이상반응(부작용)" text={cleanOfficialText(standardizeMedicalTerms(result.adverseEffects)) || "이 품목의 부작용 정보가 현재 조회 결과에 수록되어 있지 않습니다. 정보 미수록은 부작용이 없다는 의미가 아닙니다."} />
            <p className="safety-note">아래 내용은 식품의약품안전처 의약품개요정보에 수록된 허가사항입니다. 실제 발생 여부와 정도는 개인별로 다를 수 있습니다. 심한 이상 증상이나 급격한 악화가 있으면 즉시 의료기관의 도움을 받으세요.</p>
          </>}
          {activeTab === "interaction" && <>
            <InfoBlock icon={<ShieldAlert />} title="허가사항에 기재된 상호작용" text={cleanOfficialText(standardizeMedicalTerms(result.interactions)) || "허가사항에 상호작용 설명이 수록되어 있지 않습니다."} />
            <InfoBlock icon={<AlertTriangle />} title="식약처 DUR 병용금기" text={cleanOfficialText(result.durInteractions) || "DUR 병용금기 자료에서 이 품목과 연결된 항목을 확인하지 못했습니다. 조회 누락이나 API 이용 권한 문제일 수 있으므로, 금기가 없다는 뜻은 아닙니다."} />
            <IngredientOverlap items={ingredientProducts} selected={result} />
          </>}
          {activeTab === "caution" && <>
            <InfoBlock icon={<ShieldAlert />} title="복용 전 확인할 경고" text={cleanOfficialText(standardizeMedicalTerms(result.warnings)) || "별도의 경고 문구가 현재 조회 결과에 포함되어 있지 않습니다. 경고가 없다는 뜻은 아니므로 아래 사용상 주의사항과 공식 허가정보도 확인하세요."} />
            <InfoBlock icon={<BookOpen />} title="사용상의 주의사항" text={cleanOfficialText(standardizeMedicalTerms(result.precautions)) || "사용상의 주의사항 상세 정보가 현재 조회 결과에 포함되어 있지 않습니다. 정보 미수록은 주의사항이 없다는 의미가 아닙니다."} />
            <InfoBlock icon={<Clock3 />} title="용법·용량" text={cleanOfficialText(standardizeMedicalTerms(result.usage)) || "공식 데이터에 용법·용량 정보가 수록되어 있지 않습니다."} />
            <InfoBlock icon={<BookOpen />} title="보관 방법" text={cleanOfficialText(standardizeMedicalTerms(result.storage)) || "보관 방법 정보가 현재 조회 결과에 수록되어 있지 않습니다."} />
            <InfoBlock icon={<AlertTriangle />} title="식약처 DUR 복용 주의" text={cleanOfficialText(result.durCautions) || "DUR의 연령·임부·용량·투여기간·노인·효능군 중복·분할주의 자료에서 연결된 항목을 확인하지 못했습니다. 조회 누락이나 API 이용 권한 문제일 수 있으므로 주의사항이 없다는 뜻은 아닙니다."} />
            <p className="safety-note">이 화면은 조회된 품목의 일반적인 허가정보를 보여줍니다. 개인별 복용 가능 여부를 판정하지 않으며, 기저질환·임신 및 수유·연령·다른 약 복용 여부에 따른 판단은 의사 또는 약사에게 확인하세요. 전체 병용금기·연령금기·임부금기 정보가 모두 포함된 것은 아닙니다.</p>
          </>}
        </div>
        <p className="source-foot">출처: {result.source || "식품의약품안전처 의약품안전나라 / 식의약 데이터 포털"}{result.updateDate ? ` · 자료 수정일: ${result.updateDate}` : ""}{result.openDate ? ` · 공개일: ${result.openDate}` : ""}</p>
      </section>}
      {drugResults.length > 0 && <section className="drug-match-list">
        <div className="stats-result-heading"><strong>“{standardizeMedicalTerms(query)}” 검색 결과</strong><span>{drugResults.length}개 품목 · 최대 30개 표시</span></div>
        {drugResults.map((item, index) => <button key={item.itemCode || item.name || index} className={result?.itemCode === item.itemCode ? "drug-match selected" : "drug-match"} onClick={() => { void selectDrug(item); }}>
          <span className="drug-match-icon"><Pill size={18}/></span><span className="drug-match-copy"><strong>{item.name || "제품명 미상"}</strong><small>{standardizeMedicalTerms(item.ingredient) || "성분 정보 미수록"}{item.company ? ` · ${item.company}` : ""}</small><small>{standardizeMedicalTerms(item.efficacy) || "효능·효과 상세정보 미수록"}</small></span><ChevronRight size={17}/>
        </button>)}
      </section>}
      {error && <section className="notice error-notice"><AlertTriangle size={19} /><div><strong>검색을 완료하지 못했습니다.</strong><p>{error}</p></div></section>}



{drugResults.length === 0 && <>
      <section className="stats-search-section secondary-data-section">
        <div className="search-heading"><div><span className="section-kicker">RESEARCH DATA</span><h2>참고용 이상사례 통계</h2></div><span className="search-hint">의약품 검색을 보완하는 연구 자료</span></div>
        <p className="search-data-note">통계는 서비스의 보조 자료입니다. 보고 건수는 인과관계가 확인된 부작용 건수나 발생률이 아닙니다.</p>
        <div className="stats-controls">
          <div className="stats-type" role="group" aria-label="통계 검색 종류">
            <button className={statType === "symptom" ? "selected" : ""} onClick={() => { setStatType("symptom"); setStatResults([]); setStatSearched(false); }}>증상 검색</button>
            <button className={statType === "class" ? "selected" : ""} onClick={() => { setStatType("class"); setStatResults([]); setStatSearched(false); }}>효능군 검색</button>
          </div>
          <form className="stats-search-box" onSubmit={(e) => { e.preventDefault(); searchAdverse(); }}>
            <Search size={19} />
            <input value={statQuery} onChange={(e) => { setStatQuery(e.target.value); setStatSearched(false); }} placeholder={statType === "symptom" ? "예: 두통, 구역, 발진, 어지러움" : "예: 항악성종양제, 백신류"} aria-label="증상 또는 효능군 검색" />
            <button className="search-button" disabled={statLoading || !statQuery.trim()}>{statLoading ? "검색 중..." : "통계 검색"} <ArrowRight size={16} /></button>
          </form>
        </div>
        <div className="stats-examples">
          <span>예시</span>
          {(statType === "symptom" ? ["두통", "구역", "발진", "소양증"] : ["항악성종양제", "백신류", "X선조영제"]).map((term) => <button key={term} onClick={() => searchAdverse(term)}>{term}</button>)}
        </div>
        {statError && <p className="stats-error">{statError}</p>}
        {statSearched && statResults.length > 0 && <div className="stats-results">
          <div className="stats-result-heading"><strong>“{statQuery}” 검색 결과</strong><span>{statResults.length}건 · 데이터 기준일 2025.12.31</span></div>
          <div className="stats-table-wrap"><table className="stats-table"><thead><tr><th>연도</th><th>항목</th><th>순위</th><th>보고 건수</th></tr></thead><tbody>
            {statResults.map((item, index) => <tr key={`${item.year}-${item.name}-${index}`}><td>{item.year}</td><td>{standardizeMedicalTerms(item.originalName || item.name)}</td><td>{item.rank}위</td><td>{item.reports.toLocaleString("ko-KR")}건</td></tr>)}
          </tbody></table></div>
          <p className="stats-note">{statNote}</p>
        </div>}
        {statSearched && !statLoading && !statError && statResults.length === 0 && <p className="stats-empty">검색 결과가 없습니다. 현재 자료는 연도별 상위 10개 항목만 포함하므로 다른 검색어를 입력해 보세요.</p>}
      </section>

      <AnalysisDashboard />
      </>}



      </div>

      <section className="trust-strip">
        <div className="trust-heading"><Database size={18} /><strong>공식 공공데이터 기반</strong></div>
        <a href="https://nedrug.mfds.go.kr/searchDrug" target="_blank" rel="noreferrer"><span>의약품안전나라</span><ArrowRight size={13} /></a>
        <a href="https://data.mfds.go.kr/" target="_blank" rel="noreferrer"><span>식의약 데이터 포털</span><ArrowRight size={13} /></a>
        <a href="https://www.data.go.kr" target="_blank" rel="noreferrer"><span>공공데이터포털</span><ArrowRight size={13} /></a>
      </section>

      <footer>
        <div className="footer-main"><div className="brand footer-brand"><span className="brand-mark"><Activity size={17} /></span><span>ADR<span className="brand-light"> INSIGHT</span></span></div><p>연구자 이민용 · 공공데이터 기반 의약품 이상사례 분석 프로젝트</p></div>
        <div className="disclaimer"><CircleHelp size={15} /><span>본 서비스는 연구·정보 탐색을 위한 참고 자료이며 진단, 처방 또는 복용 변경을 대신하지 않습니다. 실제 복용·병용 여부는 의사 또는 약사와 확인하세요.</span></div>
      </footer>
    </main>
  );
}

// 화면에 표시하는 의학 용어만 표준 명칭으로 통일합니다. API 원문과 제품명은 변경하지 않습니다.
function standardizeMedicalTerms(value?: string) {
  if (!value) return "";
  return value
    .replace(/류마티양\s*관절염/g, "류마티스 관절염")
    .replace(/류마티스성\s*관절염/g, "류마티스 관절염");
}

function cleanOfficialText(value?: string) {
  if (!value) return "";
  return value
    .replace(/<br\s*\/?\s*>/gi, "\n")
    .replace(/<\/(p|div|li|tr|h[1-6])\s*>/gi, "\n")
    .replace(/<li[^>]*>/gi, "• ")
    .replace(/<[^>]*>/g, "")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function makePlainSummary(item: SearchResult) {
  // 원문을 그대로 반복하지 않고, 핵심 문장만 골라 보여주는 간단한 발췌형 요약
  const summarize = (value?: string, limit = 2, priority?: RegExp) => {
    if (!value?.trim()) return "";
    const normalized = standardizeMedicalTerms(value)
      .replace(/\s+/g, " ")
      .replace(/\s*([,;；])\s*/g, "$1 ")
      .trim();
    const sentences = normalized
      .split(/(?<=[.!?。！？])\s+|(?=\d+\s*[.)])/)
      .map((part) => part.trim())
      .filter((part) => part.length > 8);
    const ranked = priority
      ? [...sentences].sort((a, b) => Number(priority.test(b)) - Number(priority.test(a)))
      : sentences;
    const selected = ranked.slice(0, limit).map((part) => {
      if (part.length <= 105) return part;
      const clause = part.split(/[,;；]/).map((v) => v.trim()).find((v) => v.length >= 18 && v.length <= 105);
      return clause || part.slice(0, 102).trimEnd() + "…";
    });
    return selected.join(" ");
  };

  const efficacy = summarize(item.efficacy, 2);
  const usage = summarize(item.usage, 1, /1일|1회|회\s*복용|식전|식후|투여|용량/);
  const warnings = summarize(
    [item.warnings, item.precautions].filter(Boolean).join(" "),
    2,
    /금기|주의|피하|중단|의사|약사|임부|임신|수유|소아|음주|간장애|신장애|알레르기/
  );

  return [
    `• 어떤 약인가요? ${efficacy || "효능·효과 정보가 조회되지 않았습니다. 아래 공식 효능·효과를 확인하세요."}`,
    `• 어떻게 복용하나요? ${usage || "복용 방법 정보가 조회되지 않았습니다. 아래 공식 용법·용량을 확인하세요."}`,
    `• 무엇을 주의하나요? ${warnings || "주의사항 정보가 조회되지 않았습니다. 아래 공식 주의사항을 확인하세요."}`,
    "※ 핵심 문장을 간추린 참고 요약입니다. 정확한 복용 전에는 아래 허가사항 원문을 확인하세요."
  ].join("\n\n");
}

function IngredientOverlap({ items, selected }: { items: SearchResult[]; selected: SearchResult }) {
  const normalize = (value: string) => value.toLocaleLowerCase("ko-KR").replace(/\d+(?:\.\d+)?\s*(mg|g|μg|mcg|㎎|㎍)?/gi, "").replace(/[\s·,()]/g, "");
  const ingredient = normalize(String(selected.ingredient || "").split(/[;,，；]/)[0]);
  if (!ingredient) return <p className="detail-meta">성분 정보가 없어 검색 결과 간 중복 성분을 비교할 수 없습니다.</p>;
  const overlaps = items.filter(item => item !== selected && normalize(String(item.ingredient || "").split(/[;,，；]/)[0]).includes(ingredient));
  return <div className="overlap-panel">
    <strong>검색 결과 내 동일 성분 품목</strong>
    {overlaps.length ? <ul>{overlaps.map(item => <li key={item.itemCode || item.name}>{item.name}</li>)}</ul> : <p>현재 검색 결과에서 동일 성분으로 확인된 다른 품목이 없습니다.</p>}
    <small>검색 결과에 포함된 성분명만 비교한 참고 정보이며, 전체 의약품의 중복 여부를 보장하지 않습니다.</small>
  </div>;
}

function InfoBlock({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="info-block"><div className="info-icon">{icon}</div><div><h3>{title}</h3><p>{text}</p></div></div>;
}
