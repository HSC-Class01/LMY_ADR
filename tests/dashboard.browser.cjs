const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');

// Exercise the exported Pages site, including its /LMY_ADR base path.
const root = path.resolve('out');
const server = http.createServer((request, response) => {
  const url = new URL(request.url, 'http://localhost');
  if (!url.pathname.startsWith('/LMY_ADR/')) { response.writeHead(404).end(); return; }
  const relative = decodeURIComponent(url.pathname.slice('/LMY_ADR/'.length)) || 'index.html';
  const file = path.resolve(root, relative);
  if (!file.startsWith(root + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { response.writeHead(404).end(); return; }
  const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.csv': 'text/csv' };
  response.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
  fs.createReadStream(file).pipe(response);
});

(async () => {
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  const base = `http://127.0.0.1:${server.address().port}/LMY_ADR/`;
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const page = await browser.newPage({ viewport: { width: 1440, height: 1100 } });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    // The charts and typography must remain usable without external font services.
    await page.route('https://fonts.googleapis.com/**', route => route.abort());
    await page.goto(base, { waitUntil: 'networkidle' });
    await page.getByRole('heading', { name: '데이터로 살펴보는 이상사례' }).waitFor();
    assert.match(await page.locator('.primary-metric').textContent(), /277,279/);
    assert.equal(await page.locator('#trend-title').textContent(), '구역의 연도별 보고 건수');
    await page.getByLabel('분석 연도', { exact: true }).selectOption('2021');
    assert.match(await page.locator('.primary-metric').textContent(), /539,441/);
    assert.match(await page.locator('.reporter-summary').textContent(), /기타/);
    await page.getByRole('button', { name: '2025년 277,279건 선택', exact: true }).click();
    await page.getByLabel('추이 종류', { exact: true }).selectOption('class');
    await page.getByLabel('추이 항목', { exact: true }).selectOption('백신류');
    assert.equal(await page.locator('.trend-plot circle').count(), 4);
    assert.equal(await page.locator('.trend-table tbody tr').first().getByRole('cell', { name: '미수록', exact: true }).count(), 3);
    await page.getByLabel('추이 항목', { exact: true }).selectOption('혈압강하제');
    assert.equal(await page.locator('.trend-plot polyline').count(), 2);
    await page.getByLabel('증상 또는 효능군 검색').fill('오심');
    await page.getByRole('button', { name: '통계 검색', exact: true }).click();
    await page.waitForFunction(() => document.querySelectorAll('.stats-results tbody tr').length === 7);
    await page.getByLabel('증상 또는 효능군 검색').fill('발진');
    assert.equal(await page.locator('.stats-results').count(), 0, 'editing a query must hide results for the previous query');
    await page.getByRole('button', { name: '효능군 검색', exact: true }).click();
    await page.getByLabel('증상 또는 효능군 검색').fill('없는자료테스트');
    await page.getByRole('button', { name: '통계 검색', exact: true }).click();
    await page.locator('.stats-empty').waitFor();
    // The medicine finder must work entirely from the generated static catalog.
    assert.equal((await page.request.get(base + 'data/drug-catalog.json')).status(), 200);
    await page.getByLabel('의약품 검색').fill('타이레놀');
    await page.locator('.search-box button.search-button').click();
    await page.locator('.drug-match').first().waitFor({ timeout: 20000 });
    const firstDrug = page.locator('.drug-match').first();
    const selectedCode = await firstDrug.getAttribute('data-item-code');
    assert.ok(selectedCode, 'selected medicine must expose its item code');
    await page.route('**/data/dur/*.json', route => route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify({ items: [{
        itemCode: selectedCode,
        interactions: [{ otherItemCode: '999999999', otherItemName: '테스트 상대약', ingredient: '테스트 성분', reason: '테스트 병용 사유', type: '병용금기' }],
        cautions: [{ type: '임부금기', ingredient: '테스트 성분', reason: '테스트 복용 주의 사유' }]
      }] })
    }));
    await firstDrug.click();
    await page.locator('.results-panel .result-title h2').waitFor();
    assert.match(await page.locator('.results-panel .result-title h2').textContent(), /타이레놀/);
    await page.getByRole('button', { name: '상호작용', exact: true }).click();
    await page.getByText('식약처 DUR 병용금기', { exact: true }).waitFor();
    await page.getByText('테스트 상대약', { exact: true }).waitFor();
    await page.getByRole('button', { name: '복용 주의', exact: true }).click();
    await page.getByText('식약처 DUR 복용 주의', { exact: true }).waitFor();
    await page.getByText('테스트 복용 주의 사유', { exact: true }).waitFor();
    await page.getByRole('button', { name: '핵심 정보', exact: true }).click();

    await page.getByLabel('의약품 검색').fill('아세트아미노펜');
    await page.locator('.search-box button.search-button').click();
    await page.locator('.drug-match').first().waitFor({ timeout: 20000 });
    assert.ok(await page.locator('.drug-match').count() > 0, 'ingredient search should return products');

    await page.getByLabel('의약품 검색').fill('두통');
    await page.locator('.search-box button.search-button').click();
    await page.locator('.drug-match').first().waitFor({ timeout: 20000 });
    assert.ok(await page.locator('.drug-match').count() > 0, 'symptom search should return products');

    // Common wording, disease names, and therapeutic classes must resolve to
    // actual efficacy-text matches rather than merely showing an alias message.
    for (const term of ['어지럼증', '울렁거림', '토함', '기관지천식', '해열진통제']) {
      await page.getByLabel('의약품 검색').fill(term);
      await page.locator('.search-box button.search-button').click();
      await page.locator('.drug-match').first().waitFor({ timeout: 20000 });
      assert.ok(await page.locator('.drug-match').count() > 0, term + ' should return medicine results');
    }

    for (const file of ['adr-analysis.json', 'adr-search.json', 'adr-annual-total-2025-12-31.csv', 'adr-symptoms-2025-12-31.csv', 'adr-efficacy-groups-2025-12-31.csv']) {
      assert.equal((await page.request.get(base + 'data/' + file)).status(), 200);
    }
    fs.mkdirSync('test-results', { recursive: true });
    await page.reload({ waitUntil: 'networkidle' });
    await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth), 'mobile page overflow');
    assert.deepEqual(errors, []);
    console.log('PASS: dashboard checks, static drug-name/ingredient/symptom search, product detail selection, data URLs, mobile layout; no browser errors.');
  } finally {
    if (browser) await browser.close();
    await new Promise(resolve => server.close(resolve));
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
