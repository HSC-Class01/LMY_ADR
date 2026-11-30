"use client";

import { useState } from "react";
import { Activity, ArrowDownToLine, ArrowUpRight, BarChart3, CheckCircle2, Database } from "lucide-react";
import data from "../public/data/adr-analysis.json";

const BASE_PATH = process.env.NEXT_PUBLIC_BASE_PATH || "";
const number = (value: number) => value.toLocaleString("ko-KR");
const percent = (value: number | null) => value == null ? "비교 자료 없음" : `${value > 0 ? "+" : ""}${value.toFixed(1)}%`;
const colors = ["#2864e8", "#6e91d2", "#37a58f", "#ac8cd2", "#e9ad5e"];
type Ranking = (typeof data.symptoms)[number];

export default function AnalysisDashboard() {
  const [year, setYear] = useState(data.years[data.years.length - 1]);
  const [kind, setKind] = useState<"symptom" | "class">("symptom");
  const [focus, setFocus] = useState("구역");
  const current = data.annual.find(row => row.year === year)!;
  const symptoms = data.symptoms.filter(row => row.year === year);
  const classes = data.classes.filter(row => row.year === year);
  const records = kind === "symptom" ? data.symptoms : data.classes;
  const names = Array.from(new Set(records.map(row => row.name))).sort();
  const peak = data.annual.reduce((a, b) => b.total > a.total ? b : a);
  const largestReporter = current.reporters.reduce((a, b) => b.reports > a.reports ? b : a);
  const maxAnnual = Math.ceil(peak.total / 100000) * 100000;
  const series = data.years.map(y => ({ year: y, item: records.find(row => row.year === y && row.name === focus) }));
  const maxSeries = Math.max(...series.map(row => row.item?.reports ?? 0), 1) * 1.15;
  const point = (i: number, reports: number) => ({ x: 64 + i * 98, y: 202 - reports / maxSeries * 162 });
  const segments: string[] = [];
  let segment = "";
  series.forEach((row, i) => {
    if (!row.item) { if (segment) segments.push(segment); segment = ""; return; }
    const p = point(i, row.item.reports);
    segment += `${p.x},${p.y} `;
  });
  if (segment) segments.push(segment);

  function choose(type: "symptom" | "class", name?: string) {
    setKind(type);
    setFocus(name || (type === "symptom" ? "구역" : "항악성종양제"));
  }

  return <section className="analysis-dashboard" id="analysis" aria-labelledby="analysis-title">
    <div className="dashboard-heading">
      <div><span className="section-kicker">ADVERSE EVENT REPORTS · 2019—2025</span><h2 id="analysis-title">데이터로 살펴보는 이상사례</h2><p>저장소 CSV 3종을 분석한 연간 보고 현황입니다.</p></div>
      <label className="year-picker">분석 연도 <select value={year} onChange={e => setYear(Number(e.target.value))} aria-label="분석 연도">{[...data.years].reverse().map(y => <option key={y} value={y}>{y}년</option>)}</select></label>
    </div>
    <div className="data-context"><span><Database size={14} /> 자료 기준 {data.dataThrough} · 연간 7개년 / 순위 140행</span><a href="#data-method">출처와 분석 기준 <ArrowUpRight size={13} /></a></div>
    <div className="metric-grid" aria-live="polite">
      <article className="metric-card primary-metric"><span>{year}년 전체 보고</span><strong>{number(current.total)}<small>건</small></strong><p>보고자 유형별 합계 기준</p></article>
      <article className="metric-card"><span>전년 대비 보고 건수</span><strong className="metric-change">{percent(current.yoy)}</strong><p>{current.change == null ? "이전 연도 자료가 없습니다" : `${current.change >= 0 ? "+" : ""}${number(current.change)}건 · ${year - 1}년 대비`}</p></article>
      <article className="metric-card"><span>증상 보고 1위</span><strong className="metric-name">{symptoms[0].name}</strong><p>{number(symptoms[0].reports)}건 · 증상별 상위 10개 중</p></article>
      <article className="metric-card"><span>효능군 보고 1위</span><strong className="metric-name">{classes[0].name}</strong><p>{number(classes[0].reports)}건 · 효능군별 상위 10개 중</p></article>
    </div>
    <p className="interpretation-note"><Activity size={15} /><span>보고 건수는 발생률이나 인과관계가 확정된 부작용 건수가 아닙니다. 증상·효능군 순위를 약물의 위험도 순위로 해석할 수 없습니다.</span></p>

    <div className="dashboard-two-columns">
      <article className="chart-card annual-card">
        <div className="chart-heading"><div><span className="section-kicker">ANNUAL TREND</span><h3>연도별 전체 보고 추이</h3></div><span className="unit-label">단위: 건</span></div>
        <div className="annual-chart" role="group" aria-label="연도별 전체 보고 건수. 막대를 선택하면 분석 연도가 변경됩니다.">
          <div className="annual-axis" aria-hidden="true"><span>{number(maxAnnual)}</span><span>{number(maxAnnual / 2)}</span><span>0</span></div>
          <div className="annual-bars">{data.annual.map(row => <button type="button" key={row.year} className={`annual-column ${year === row.year ? "is-selected" : ""}`} onClick={() => setYear(row.year)} aria-pressed={year === row.year} aria-label={`${row.year}년 ${number(row.total)}건 선택`}>
            <span className="annual-value">{number(row.total)}</span><span className="annual-track"><span className="annual-fill" style={{ height: `${row.total / maxAnnual * 100}%` }} /></span><span className="annual-year">{row.year}</span>
          </button>)}</div>
        </div>
        <p className="chart-caption">{peak.year}년 {number(peak.total)}건으로 관측 기간 중 가장 많습니다. 보고량의 변화만으로 실제 발생 위험의 변화를 판단할 수 없습니다.</p>
      </article>

      <article className="chart-card reporter-card">
        <div className="chart-heading"><div><span className="section-kicker">REPORTING CHANNELS</span><h3>{year}년 보고자 유형</h3></div><span className="unit-label">전체 보고 대비</span></div>
        <div className="reporter-summary"><strong>{(largestReporter.reports / current.total * 100).toFixed(1)}<small>%</small></strong><span>{largestReporter.name}<br />가장 큰 보고 비중</span></div>
        <div className="reporter-stack" aria-hidden="true">{current.reporters.map((row, i) => <span key={row.name} style={{ width: `${row.reports / current.total * 100}%`, background: colors[i] }} />)}</div>
        <ul className="reporter-list">{current.reporters.map((row, i) => <li key={row.name}><span className="reporter-name"><i style={{ background: colors[i] }} />{row.name}</span><strong>{number(row.reports)}건</strong><span>{(row.reports / current.total * 100).toFixed(2)}%</span></li>)}</ul>
      </article>
    </div>

    <div className="dashboard-two-columns ranking-grid">
      <RankingCard title="증상별 상위 10개" subtitle="SYMPTOM RANKING" items={symptoms} all={data.symptoms} year={year} onSelect={name => choose("symptom", name)} />
      <RankingCard title="효능군별 상위 10개" subtitle="THERAPEUTIC CLASS RANKING" items={classes} all={data.classes} year={year} onSelect={name => choose("class", name)} />
    </div>

    <article className="chart-card item-trend" id="item-trend">
      <div className="chart-heading trend-heading"><div><span className="section-kicker">EXPLORE A PATTERN</span><h3>항목별 연도 비교</h3><p>순위 항목을 선택하거나 아래에서 비교할 항목을 바꾸세요.</p></div><div className="trend-selectors"><label><span>항목 종류</span><select value={kind} onChange={e => choose(e.target.value as "symptom" | "class")} aria-label="추이 종류"><option value="symptom">증상</option><option value="class">효능군</option></select></label><label><span>비교 항목</span><select value={focus} onChange={e => setFocus(e.target.value)} aria-label="추이 항목">{names.map(name => <option key={name}>{name}</option>)}</select></label></div></div>
      <div className="trend-plot"><svg viewBox="0 0 720 248" role="img" aria-labelledby="trend-title trend-description"><title id="trend-title">{`${focus}의 연도별 보고 건수`}</title><desc id="trend-description">{series.map(row => `${row.year}년 ${row.item ? number(row.item.reports) + "건" : "상위 10개 밖 또는 미수록"}`).join(", ")}</desc>
        {[0, 0.5, 1].map(ratio => <g key={ratio}><line x1="64" y1={202 - ratio * 162} x2="652" y2={202 - ratio * 162} stroke="#e6ebf2" strokeDasharray="4 5" /><text x="54" y={206 - ratio * 162} textAnchor="end" className="axis-text">{number(Math.round(ratio * maxSeries))}</text></g>)}
        {segments.map((points, i) => <polyline key={i} points={points} fill="none" stroke="#2864e8" strokeWidth="3" strokeLinejoin="round" />)}
        {series.map((row, i) => <g key={row.year}>{row.item && <><circle cx={point(i, row.item.reports).x} cy={point(i, row.item.reports).y} r="5" fill="#fff" stroke="#2864e8" strokeWidth="2.5"><title>{`${row.year}년: ${number(row.item.reports)}건`}</title></circle><text x={point(i, row.item.reports).x + (i === 0 ? 8 : i === series.length - 1 ? -8 : 0)} y={point(i, row.item.reports).y - 13} textAnchor={i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"} className="point-text">{number(row.item.reports)}</text></>}<text x={64 + i * 98} y="228" textAnchor="middle" className="axis-text">{row.year}</text>{!row.item && <text x={64 + i * 98} y="193" textAnchor="middle" className="axis-text">미수록</text>}</g>)}
      </svg></div>
      <div className="stats-table-wrap"><table className="stats-table trend-table"><caption className="sr-only">{focus}의 연간 건수와 순위</caption><thead><tr><th scope="col">연도</th>{series.map(row => <th scope="col" key={row.year}>{row.year}</th>)}</tr></thead><tbody><tr><th scope="row">보고 건수</th>{series.map(row => <td key={row.year}>{row.item ? number(row.item.reports) : "미수록"}</td>)}</tr><tr><th scope="row">순위</th>{series.map(row => <td key={row.year}>{row.item ? `${row.item.rank}위` : "—"}</td>)}</tr></tbody></table></div>
      <p className="chart-caption">미수록은 상위 10개 밖이거나 자료에 없는 경우입니다. 0건으로 처리하지 않으며 선도 연결하지 않습니다. ‘오심’과 ‘구역’, 해열·진통·소염제의 구두점 차이는 통일했습니다.</p>
    </article>

    <article className="insight-panel"><div className="insight-title"><BarChart3 size={21} /><div><span className="section-kicker">WHAT THE DATA SHOWS</span><h3>{year}년 분석 메모</h3></div></div><ul>
      <li>전체 보고는 <strong>{number(current.total)}건</strong>입니다.{current.yoy != null && <> 전년보다 {number(Math.abs(current.change!))}건 <strong>{Math.abs(current.yoy).toFixed(1)}% {current.yoy >= 0 ? "증가" : "감소"}</strong>했습니다.</>}</li>
      <li>{largestReporter.name} 보고가 <strong>{number(largestReporter.reports)}건({(largestReporter.reports / current.total * 100).toFixed(1)}%)</strong>으로 가장 많습니다. 보고 경로의 구성을 나타내는 비율입니다.</li>
      <li>수록된 순위에서 증상은 <strong>{symptoms[0].name} {number(symptoms[0].reports)}건</strong>, 효능군은 <strong>{classes[0].name} {number(classes[0].reports)}건</strong>이 1위입니다.</li>
    </ul><p>이 메모는 CSV 수치의 기술통계 요약입니다. 보고량 변화의 원인이나 특정 약물과 증상의 인과관계를 추정하지 않습니다.</p></article>

    <details className="data-method" id="data-method"><summary><span><CheckCircle2 size={17} /> 데이터 출처·검증 범위·다운로드</span><span>자세히 보기</span></summary><div className="method-body">
      <p><strong>분석 자료:</strong> {data.source}. 기간은 2019~2025년이며 증상·효능군은 각 연도 상위 10개만 포함합니다. 전체 보고 표와 순위 표는 집계 단위가 달라 서로 더하거나 전체 보고 대비 비율로 환산하지 않습니다.</p>
      <p><strong>검증 상태:</strong> {data.verification} 원문 게시처는 <a href={data.officialSourceUrl} target="_blank" rel="noreferrer">의약품안전나라 이상사례보고동향</a>입니다. 공식 게시판의 2025년도 보고서 등록은 확인했으나, CSV와 보고서 전체 수치의 일치 여부는 확인하지 못했습니다.</p>
      <p><strong>계산 방식:</strong> 전년 대비 증감률 = (당해 연도 − 전년도) ÷ 전년도 × 100. 전년도 값이 없거나 0이면 계산하지 않습니다. 보고자 구성비 = 유형별 건수 ÷ 해당 연도 전체 보고 × 100. 반올림으로 비율의 합이 100%와 다를 수 있습니다.</p>
      <p><strong>표기 통일:</strong> 영어 병기 괄호를 제거하고, 오심 → 구역, 해열 진통소염제·해열.진통.소염제 → 해열·진통·소염제로 통일했습니다. 원래 항목명은 검색 결과와 JSON의 originalName에서 확인할 수 있습니다.</p>
      <div className="download-links">{Object.entries(data.sourceFiles).map(([key, file]) => <a key={key} href={`${BASE_PATH}/data/${file}`} download><ArrowDownToLine size={14} />{key === "annual" ? "연간 전체 보고" : key === "symptom" ? "증상별 순위" : "효능군별 순위"} CSV</a>)}<a href={`${BASE_PATH}/data/adr-analysis.json`} download><ArrowDownToLine size={14} />분석 JSON</a></div>
      <div className="availability-list">{data.availability.map(item => <div key={item.file}><span>{item.label}</span><strong>{item.count ? `${number(item.count)}건 수록` : "데이터 미수집"}</strong></div>)}</div>
      <p>제품·성분별 이상사례 원자료와 노출 인구가 없어 제품별 발생률, 약물·증상 연관성 분석, 병용 안전성 판단을 제공하지 않습니다.</p>
    </div></details>
  </section>;
}

function RankingCard({ title, subtitle, items, all, year, onSelect }: { title: string; subtitle: string; items: Ranking[]; all: Ranking[]; year: number; onSelect: (name: string) => void }) {
  const maximum = items[0].reports;
  return <article className="chart-card ranking-card"><div className="chart-heading"><div><span className="section-kicker">{subtitle}</span><h3>{year}년 {title}</h3></div><span className="unit-label">건수 / 전년 대비</span></div>
    <ol className="ranking-list">{items.map(item => {
      const previous = all.find(row => row.year === year - 1 && row.name === item.name);
      const yoy = previous && previous.reports > 0 ? (item.reports - previous.reports) / previous.reports * 100 : null;
      return <li key={item.name}><a href="#item-trend" className="ranking-row" onClick={() => onSelect(item.name)} aria-label={`${item.name} ${number(item.reports)}건, 연도별 비교 보기`}><span className="rank-number">{item.rank.toString().padStart(2, "0")}</span><div className="rank-main"><span title={item.originalName}>{item.name}</span><div className="rank-track"><span style={{ width: `${item.reports / maximum * 100}%` }} /></div></div><div className="rank-values"><strong>{number(item.reports)}</strong><span>{yoy == null ? "전년 비교 불가" : percent(yoy)}</span></div></a></li>;
    })}</ol><p className="chart-caption">항목을 선택하면 연도별 추이를 볼 수 있습니다. 전년도 상위 10개에 없으면 증감률을 계산하지 않습니다.</p></article>;
}
