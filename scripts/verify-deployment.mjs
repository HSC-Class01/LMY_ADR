import fs from 'node:fs/promises';
import assert from 'node:assert/strict';

const base = process.env.DEPLOYED_URL;
if (!base?.startsWith('https://')) throw new Error('DEPLOYED_URL must be the Pages deployment output URL.');
const expected = JSON.parse(await fs.readFile('public/data/adr-analysis.json', 'utf8'));
let failure;
for (let attempt = 1; attempt <= 12; attempt++) {
  try {
    const response = await fetch(base, { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    assert.equal(response.status, 200, 'public dashboard HTTP status');
    const html = await response.text();
    assert.ok(html.includes('데이터로 살펴보는 이상사례'), 'public dashboard heading');
    const result = await fetch(new URL('data/adr-analysis.json', base), { signal: AbortSignal.timeout(15000), cache: 'no-store' });
    assert.equal(result.status, 200, 'public analysis JSON status');
    assert.deepEqual(await result.json(), expected, 'deployed analysis must match this build');
    const assets = [...html.matchAll(/(?:src|href)="([^"]*\/_next\/static\/[^"?]+\.(?:js|css))"/g)].map(match => match[1]);
    assert.ok(assets.length >= 2, 'static JavaScript and CSS URLs');
    for (const asset of new Set(assets)) {
      const resource = await fetch(new URL(asset, base), { signal: AbortSignal.timeout(15000) });
      assert.equal(resource.status, 200, 'public asset ' + asset);
    }
    console.log('Verified public Pages URL: ' + base + ' (HTTP 200, dashboard heading, matching analysis JSON, static assets)');
    process.exit(0);
  } catch (error) {
    failure = error;
    console.log('Pages availability check ' + attempt + '/12: ' + error.message);
    if (attempt < 12) await new Promise(resolve => setTimeout(resolve, 5000));
  }
}
throw failure;
