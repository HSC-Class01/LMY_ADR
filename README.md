# ADR Insight — 의약품 이상사례·안전정보 탐색

**연구자:** 이민용  
**연구주제:** 공공데이터 기반 의약품 이상사례(부작용) 패턴 분석 및 주요 주의사항 요약 AI 에이전트 개발

## 운영 구조 (Vercel 미사용)

- **GitHub Actions:** 공공데이터 API를 정기 수집하고 JSON 파일을 갱신
- **GitHub 저장소:** 웹사이트가 읽을 수 있는 공개 데이터(JSON/CSV) 저장
- **GitHub Pages:** Next.js 정적 내보내기 결과를 웹사이트로 게시
- **브라우저:** 저장된 JSON에서 의약품명·성분명·이상사례 통계를 검색

**[분석 대시보드 열기](https://hsc-class01.github.io/LMY_ADR/)** · [HSC-Class01 프로젝트 목록](https://github.com/HSC-Class01)

## 데이터 분석 대시보드

- 2019~2025년 전체 보고 추이와 전년 대비 증감률
- 분석 연도를 선택하면 갱신되는 증상·효능군 상위 10개 및 보고자 구성비
- 개별 항목의 연도별 건수·순위 비교와 수치에 근거한 분석 메모
- 원본 CSV 3종 및 분석 JSON 다운로드
- 상위 10개에 없는 항목은 미수록으로 표시하고, 증감률·추이를 0건으로 왜곡하지 않음

2025년 저장소 CSV의 전체 보고는 **277,279건**, 전년 대비 **23,793건(+9.4%)**입니다. 증상 1위는 구역(35,800건), 효능군 1위는 항악성종양제(33,441건)입니다. 이는 보고 건수 순위이며 발생률이나 약물의 위험도 순위가 아닙니다.

### 자료 및 검증 범위

| 자료 | 범위 | 분석 시 처리 |
| --- | --- | --- |
| 연간 보고 합계 CSV | 2019~2025년, 보고자 5개 유형 | 유형별 합계와 전체 합계 일치 검증 |
| 증상별 CSV | 7개년 × 상위 10개 = 70행 | 오심·구역 통일, 영어 병기 제거, 원래 항목명 보존 |
| 효능군별 CSV | 7개년 × 상위 10개 = 70행 | 해열·진통·소염제 구두점 표기 통일 |

통계는 저장소에 이미 등록된 CSV를 계산한 결과입니다. [공식 보고동향 게시판](https://nedrug.mfds.go.kr/bbs/2)에서 2025년도 보고서 등록은 확인했으나, 원문 전체 수치와 CSV의 개별 대조는 미완료입니다.

증상·효능군 표는 전체 보고 표와 집계 단위가 달라 서로 더하거나 전체 보고 대비 점유율로 환산하지 않습니다. 제품별 원자료와 노출 인구가 없어 제품별 발생률·인과관계를 분석하지 않습니다.

의약품 허가정보, DUR, e약은요 JSON은 현재 0건입니다. 관련 기능은 미수집 상태를 표시합니다. 인증키·API의 정상 작동을 확인했다는 의미가 아닙니다.

## 자동화

### 데이터 수집
`.github/workflows/collect-data.yml`이 매일 한국시간 03:17 (UTC 18:17) 실행되며 Actions 탭에서 수동 실행도 가능합니다. 현재 제품 허가정보 API가 연결되어 있습니다.

필요한 GitHub Actions Secrets:
- `DATA_GO_KR_API_KEY`: 공공데이터포털의 식품의약품안전처_의약품 제품 허가정보 인증키
- `MFDS_API_KEY`: DUR/e약은요 API 인증키 (해당 API 연결 시)

필요한 GitHub Actions Variables (DUR/e약은요 API 명세를 확인한 뒤 설정):
- `MFDS_DUR_API_URL`
- `MFDS_EYAK_API_URL`

### API 키 등록 방법
1. GitHub 저장소의 **Settings**로 이동
2. **Secrets and variables → Actions** 선택
3. **New repository secret**에서 이름과 인증키 등록
4. 키를 소스코드, JSON 파일, 브라우저 코드에 직접 입력하지 않습니다.

## 공식 데이터 출처
- [식품의약품안전처_의약품 제품 허가정보](https://www.data.go.kr/data/15095677/openapi.do) — 제품명, 업체, 주성분 등 허가 품목정보
- [식의약 데이터 포털](https://data.mfds.go.kr/) — DUR 품목정보 및 의약품개요정보(e약은요)
- [한국의약품안전관리원](https://www.drugsafe.or.kr/) — 이상사례 보고 통계 원자료

제품 허가정보 API의 공식 요청 경로는 `https://apis.data.go.kr/1471000/DrugPrdtPrmsnInfoService08/getDrugPrdtPrmsnInq08`입니다. 응답 필드와 API 제공 범위는 공식 명세를 우선합니다.

## 로컬 개발
```bash
npm install
npm run dev
```

계산·데이터 검증:
```bash
npm test
npm run lint
```

정적 사이트 빌드:
```bash
NEXT_PUBLIC_BASE_PATH=/LMY_ADR npm run build
```
빌드 결과는 `out/`에 생성됩니다.

## GitHub Pages 설정
1. 저장소 **Settings → Pages**로 이동
2. **Build and deployment → Source**를 **GitHub Actions**로 설정
3. `main`에 push하면 `.github/workflows/deploy.yml`이 정적 빌드 및 배포 수행

## 현재 구현 범위와 남은 작업
- [x] GitHub Pages용 Next.js 정적 내보내기 설정
- [x] GitHub Pages 자동 배포 workflow
- [x] 일일 데이터 수집 workflow
- [x] 의약품 제품 허가정보 API 수집 스크립트
- [x] 기존 이상사례 CSV를 정적 JSON 검색 인덱스로 변환
- [x] 저장된 JSON 기반 검색 및 데이터 미수집 상태 안내
- [x] 연간 추이·증상/효능군 순위·보고자 구성비 분석 대시보드
- [x] 합계·순위 검증 및 표기 통일·결측 처리 계산 테스트
- [ ] 실제 API 키 등록 후 첫 데이터 수집 및 응답 필드 검증
- [ ] DUR 품목정보 API의 정확한 엔드포인트/응답 구조 확정 및 연동
- [ ] e약은요 API의 정확한 엔드포인트/응답 구조 확정 및 연동
- [ ] 상세 허가사항·용법·주의사항 데이터 보강
- [ ] 배포 workflow 실제 성공 여부 확인


## 검증 현황 (2026-11-30)

- 계산·데이터 검증 테스트 5개 통과, TypeScript 검사와 정적 빌드 통과
- Chromium 브라우저에서 연도 선택, 보고자 구성, 미수록 연도, 추이 단절, 오심·구역 검색, 검색어 변경 시 이전 결과 숨김, 데이터 다운로드, 390px 모바일 너비 검증 통과
- 브라우저 런타임 오류 없음. 그래프 SVG 제목의 초기 렌더링 불일치 수정
- **공개 배포는 대기 중**: [검증 실행](https://github.com/HSC-Class01/LMY_ADR/actions/runs/46338711506)의 Configure GitHub Pages 단계에서 404 발생. 저장소 API의 `has_pages=false` 확인
- [저장소 Pages 설정](https://github.com/HSC-Class01/LMY_ADR/settings/pages)에서 Source를 **GitHub Actions**로 활성화한 뒤 실패한 배포 작업을 재실행해야 함
- 배포 후 공개 페이지·분석 JSON·정적 파일의 HTTP 응답을 확인하는 단계까지 구성 완료

## 안전성 및 연구상 유의사항
- 이상사례 보고 건수는 인과관계가 확정된 부작용 건수 또는 발생률과 동일하지 않습니다.
- DUR 병용금기·주의는 공식 데이터에 근거해 제공해야 합니다.
- 자료가 없다는 이유만으로 병용해도 안전하다고 판단하지 않습니다.
- 공식 근거가 없는 상호작용은 추측해 표시하지 않습니다.
- 본 서비스는 연구·정보 탐색용이며 진단, 처방, 복약 변경을 대신하지 않습니다.
