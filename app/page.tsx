"use client";

import { useState } from "react";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
import {
  Activity, AlertTriangle, ArrowRight, BookOpen, CheckCircle2,
  ChevronRight, CircleHelp, Clock3, Database, FileText, HeartPulse,
  Pill, Search, ShieldAlert, Sparkles, X
} from "lucide-react";

type AdverseResult = { year: number; rank: number; name: string; reports: number };

type SearchResult = {
  name?: string;
  ingredient?: string;
  company?: string;
  itemCode?: string;
  efficacy?: string;
  usage?: string;
  warnings?: string;
  interactions?: string;
  adverseEffects?: string;
  source?: string;
};

export default function Home() {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResult | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [activeTab, setActiveTab] = useState("overview");
  const [statQuery, setStatQuery] = useState("");
  const [statType, setStatType] = useState<"symptom" | "class">("symptom");
  const [statResults, setStatResults] = useState<AdverseResult[]>([]);
  const [statNote, setStatNote] = useState("");
  const [statError, setStatError] = useState("");
  const [statLoading, setStatLoading] = useState(false);

  async function searchDrug(value = query) {
    const term = value.trim();
    if (!term) return;
    setQuery(term);
    setLoading(true);
    setError("");
    setResult(null);
    try {
      const response = await fetch(`${BASE_PATH}/data/drugs.json`);
      if (!response.ok) throw new Error("의약품 데이터 파일을 불러오지 못했습니다.");
      const data = await response.json();
      const items: SearchResult[] = Array.isArray(data.items) ? data.items : [];
      const normalized = (text: string) => text.toLocaleLowerCase("ko-KR").replace(/[\\s·.,()_-]/g, "");
      const needle = normalized(term);
      const matches = items.filter((item) =>
        normalized(item.name || "").includes(needle) ||
        normalized(item.ingredient || "").includes(needle)
      );
      if (!matches.length) throw new Error("저장된 의약품 자료에서 검색 결과를 찾지 못했습니다. 데이터가 아직 수집되지 않았거나 검색어와 일치하는 품목이 없을 수 있습니다.");
      setResult(matches[0]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "검색 결과를 불러오지 못했습니다.");
    } finally {
      setLoading(false);
    }
  }

  async function searchAdverse(value = statQuery) {
    const term = value.trim();
    if (!term) return;
    setStatQuery(term); setStatLoading(true); setStatError(""); setStatResults([]);
    try {
      const response = await fetch(`${BASE_PATH}/data/adr-search.json`);
      if (!response.ok) throw new Error("이상사례 통계 파일을 불러오지 못했습니다.");
      const data = await response.json();
      const normalized = (text: string) => text.toLocaleLowerCase("ko-KR").replace(/[\\s·.,()_-]/g, "");
      const needle = normalized(term);
      const matches = (data.items || []).filter((item: AdverseResult & { type: string }) =>
        item.type === statType && normalized(item.name).includes(needle)
      );
      setStatResults(matches);
      setStatNote("이 수치는 이상사례 보고 건수이며 약물과 증상 사이의 인과관계가 확정된 부작용 건수 또는 발생률을 의미하지 않습니다. 현재 자료는 연도별 상위 10개 항목만 포함합니다.");
    } catch (e) { setStatError(e instanceof Error ? e.message : "통계 검색에 실패했습니다."); }
    finally { setStatLoading(false); }
  }

  const tabs = [
    ["overview", "기본 정보"],
    ["adverse", "이상사례"],
    ["interaction", "병용 주의"],
    ["caution", "복용 주의사항"],
  ];

  return (
    <main className="page-shell">
      <header className="topbar">
        <a className="brand" href="#"><span className="brand-mark"><Activity size={19} /></span><span>ADR<span className="brand-light"> INSIGHT</span></span></a>
        <div className="top-meta"><span className="live-dot" /> 공공데이터 기반 의약품 안전정보 탐색</div>
        <a className="source-link" href="https://nedrug.mfds.go.kr" target="_blank" rel="noreferrer">공식 출처 <ArrowRight size={14} /></a>
      </header>

      <section className="hero">
        <div className="hero-copy">
          <div className="eyebrow"><Sparkles size={14} /> DRUG SAFETY INTELLIGENCE</div>
          <h1>약 이름만 검색하면,<br /><em>안전정보</em>가 한눈에.</h1>
          <p>의약품 이상사례, 병용금기, 복용 시 주의사항을<br className="desktop-break" /> 공공데이터에 근거해 빠르게 찾아보세요.</p>
        </div>
        <div className="hero-art" aria-hidden="true">
          <div className="orb orb-one" /><div className="orb orb-two" />
          <div className="pill-visual"><Pill size={56} strokeWidth={1.15} /></div>
          <div className="orbit-label label-a"><ShieldAlert size={15} /> 안전성 정보</div>
          <div className="orbit-label label-b"><Activity size={15} /> 이상사례 패턴</div>
        </div>
      </section>

      <section className="search-section">
        <div className="search-heading"><div><span className="section-kicker">QUICK SEARCH</span><h2>어떤 의약품이 궁금하신가요?</h2></div><span className="search-hint">제품명 또는 성분명으로 검색</span></div>
        <form className="search-box" onSubmit={(e) => { e.preventDefault(); searchDrug(); }}>
          <Search size={21} />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="예: 타이레놀, 아세트아미노펜, 이부프로펜" aria-label="의약품명 검색" />
          {query && <button type="button" className="clear-btn" onClick={() => { setQuery(""); setResult(null); setError(""); }} aria-label="검색어 지우기"><X size={17} /></button>}
          <button className="search-button" disabled={loading || !query.trim()}>{loading ? "검색 중..." : "의약품 검색"} <ArrowRight size={17} /></button>
        </form>
        <div className="popular"><span>빠른 검색</span>{["타이레놀", "이부프로펜", "아스피린", "항히스타민제"].map((term) => <button key={term} onClick={() => searchDrug(term)}>{term}</button>)}</div>
      </section>

      <section className="stats-search-section">
        <div className="search-heading"><div><span className="section-kicker">ADVERSE EVENT DATA</span><h2>증상 또는 효능군으로 통계 검색</h2></div><span className="search-hint">2019~2025년 연도별 상위 10개 항목</span></div>
        <div className="stats-controls">
          <div className="stats-type" role="group" aria-label="통계 검색 종류">
            <button className={statType === "symptom" ? "selected" : ""} onClick={() => { setStatType("symptom"); setStatResults([]); }}>증상 검색</button>
            <button className={statType === "class" ? "selected" : ""} onClick={() => { setStatType("class"); setStatResults([]); }}>효능군 검색</button>
          </div>
          <form className="stats-search-box" onSubmit={(e) => { e.preventDefault(); searchAdverse(); }}>
            <Search size={19} />
            <input value={statQuery} onChange={(e) => setStatQuery(e.target.value)} placeholder={statType === "symptom" ? "예: 두통, 구역, 발진, 어지러움" : "예: 항악성종양제, 백신류"} aria-label="증상 또는 효능군 검색" />
            <button className="search-button" disabled={statLoading || !statQuery.trim()}>{statLoading ? "검색 중..." : "통계 검색"} <ArrowRight size={16} /></button>
          </form>
        </div>
        <div className="stats-examples">
          <span>예시</span>
          {(statType === "symptom" ? ["두통", "구역", "발진", "소양증"] : ["항악성종양제", "백신류", "X선조영제"]).map((term) => <button key={term} onClick={() => searchAdverse(term)}>{term}</button>)}
        </div>
        {statError && <p className="stats-error">{statError}</p>}
        {statResults.length > 0 && <div className="stats-results">
          <div className="stats-result-heading"><strong>“{statQuery}” 검색 결과</strong><span>{statResults.length}건 · 데이터 기준일 2025.12.31</span></div>
          <div className="stats-table-wrap"><table className="stats-table"><thead><tr><th>연도</th><th>항목</th><th>순위</th><th>보고 건수</th></tr></thead><tbody>
            {statResults.map((item, index) => <tr key={`${item.year}-${item.name}-${index}`}><td>{item.year}</td><td>{item.name}</td><td>{item.rank}위</td><td>{item.reports.toLocaleString("ko-KR")}건</td></tr>)}
          </tbody></table></div>
          <p className="stats-note">{statNote}</p>
        </div>}
        {statQuery && !statLoading && !statError && statResults.length === 0 && <p className="stats-empty">검색 결과가 없습니다. 현재 자료는 연도별 상위 10개 항목만 포함하므로 다른 검색어를 입력해 보세요.</p>}
      </section>

      {error && <section className="notice error-notice"><AlertTriangle size={19} /><div><strong>검색을 완료하지 못했습니다.</strong><p>{error}</p></div></section>}

      {result && <section className="results-panel">
        <div className="result-title"><div><span className="section-kicker">DRUG PROFILE</span><h2>{result.name || query}</h2><p>{result.ingredient || "성분 정보 확인 중"} {result.company ? `· ${result.company}` : ""}</p></div><span className="verified"><CheckCircle2 size={15} /> 데이터 조회 결과</span></div>
        <nav className="tabs">{tabs.map(([id, label]) => <button key={id} className={activeTab === id ? "active" : ""} onClick={() => setActiveTab(id)}>{label}</button>)}</nav>
        <div className="result-content">
          {activeTab === "overview" && <InfoBlock icon={<Pill />} title="의약품 기본 정보" text={result.efficacy || "공식 데이터에서 확인된 효능·효과 정보가 표시됩니다."} />}
          {activeTab === "adverse" && <InfoBlock icon={<Activity />} title="이상사례 정보" text={result.adverseEffects || "연도별·효능군별·증상별 이상사례 보고 데이터가 연결되면 이 영역에서 확인할 수 있습니다."} />}
          {activeTab === "interaction" && <InfoBlock icon={<ShieldAlert />} title="병용금기 및 병용주의" text={result.interactions || "공식 DUR 데이터에 근거한 병용금기·주의 약물 정보가 표시됩니다."} />}
          {activeTab === "caution" && <InfoBlock icon={<BookOpen />} title="복용 주의사항" text={result.warnings || result.usage || "허가사항 및 e약은요 정보에 등록된 복용법·주의사항이 표시됩니다."} />}
        </div>
        <p className="source-foot">출처: {result.source || "식품의약품안전처 의약품안전나라 / 식의약 데이터 포털"}</p>
      </section>}

      {!result && !error && <section className="feature-grid">
        <article className="feature-card"><div className="feature-icon blue"><Pill size={20} /></div><span className="feature-tag">01 / DRUG INFO</span><h3>의약품 빠른 검색</h3><p>제품명과 성분명으로 의약품을 찾고 효능·효과와 기본 정보를 확인합니다.</p><ArrowRight className="feature-arrow" size={17} /></article>
        <article className="feature-card"><div className="feature-icon orange"><ShieldAlert size={20} /></div><span className="feature-tag">02 / DUR CHECK</span><h3>병용금기·주의 약물</h3><p>함께 복용하면 안 되거나 주의가 필요한 성분 조합을 공식 DUR 기준으로 확인합니다.</p><ArrowRight className="feature-arrow" size={17} /></article>
        <article className="feature-card"><div className="feature-icon purple"><Activity size={20} /></div><span className="feature-tag">03 / ADR PATTERN</span><h3>부작용 패턴 분석</h3><p>연도별·효능군별·증상별 이상사례 보고 현황을 통계와 그래프로 살펴봅니다.</p><ArrowRight className="feature-arrow" size={17} /></article>
      </section>}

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

function InfoBlock({ icon, title, text }: { icon: React.ReactNode; title: string; text: string }) {
  return <div className="info-block"><div className="info-icon">{icon}</div><div><h3>{title}</h3><p>{text}</p></div></div>;
}
