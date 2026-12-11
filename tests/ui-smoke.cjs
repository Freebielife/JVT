const assert = require('node:assert/strict');
const path = require('node:path');
const {pathToFileURL} = require('node:url');
const {chromium} = require('playwright');
const snapshot = require('../data/snapshot.json');

async function verifyPage(browser, width) {
  const page = await browser.newPage({viewport: {width, height: 900}});
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('http**/*', route => {
    const url = route.request().url();
    if (url.endsWith('/data/snapshot.json')) return route.fulfill({json: snapshot});
    if (['image', 'font', 'stylesheet', 'script'].includes(route.request().resourceType())) {
      errors.push(`External render dependency ${url}`);
    }
    return route.abort();
  });
  try {
    await page.goto(pathToFileURL(path.join(__dirname, '../index.html')).href);
    await page.locator('#views button').first().waitFor();
    for (const lang of ['ru', 'en']) {
      await page.locator('#'+lang).click();
      const navigation = page.locator('#nav a[href="#burnSummary"]');
      assert.equal(await navigation.innerText(), lang === 'ru' ? 'Сожжено' : 'Burned');
      await navigation.click();
      await page.waitForFunction(() => location.hash === '#burnSummary' &&
        document.querySelector('#burnSummary').getBoundingClientRect().top >=
        document.querySelector('header').getBoundingClientRect().bottom);
      const info = await page.evaluate(() => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        missingAnchors: [...document.querySelectorAll('a[href^="#"]')].filter(a => !document.getElementById(a.hash.slice(1))).length,
        links: [...document.querySelectorAll('.tradeActions a, .contractActions a[href*=TrenchingApp]')].map(a => a.href),
        buttonSizes: [...document.querySelectorAll('.tradeActions a')].map(a => [a.offsetWidth, a.offsetHeight]),
        venues: [...document.querySelectorAll('.venue')].map(group => [group.dataset.venue, group.open]),
        logo: getComputedStyle(document.querySelector('.headerProjectLogo')).backgroundImage,
      }));
      assert.equal(info.overflow, false);
      assert.equal(info.missingAnchors, 0);
      assert.equal(info.links[0], 'https://t.me/JVault');
      assert.equal(info.links[1], 'https://t.me/TrenchingApp?start=ref_freebie_'+snapshot.token);
      assert.equal(info.links[2], info.links[1]);
      assert.deepEqual(info.buttonSizes[0], info.buttonSizes[1]);
      assert.deepEqual(info.venues, ['STON.fi','DeDust','TONCO','Moon.cx'].map(venue => [venue, false]));
      assert.match(info.logo, /^url\("data:image\/webp;base64,/);
      assert.equal(await page.locator('.headerProjectLogo .brandGlyph').count(), 0);
      assert.equal(await page.locator('#burnSummary details').count(), 0);
      assert.equal(await page.locator('#burnAmounts dt .oldIcon').count(), 3);
      assert.ok(await page.locator('#plot svg').isVisible());
      const more = page.locator('#holdersMore');
      await more.click();
      assert.equal(await page.locator('#rank > *').count(), 20);
      await more.click();
      assert.equal(await page.locator('#rank > *').count(), 10);
      await page.locator('.venue summary').first().click();
      await page.locator('.venue summary').nth(1).click();
      assert.equal(await page.locator('.venue[open]').count(), 2);
      await page.evaluate(() => { window.savedPool = document.querySelector('.venue'); });
      await page.locator('#refreshData').click();
      await page.waitForFunction(() => !document.querySelector('#refreshData').disabled);
      assert.ok(await page.evaluate(() => window.savedPool === document.querySelector('.venue')));
      await page.locator('.venue summary').first().click();
      await page.locator('.venue summary').nth(1).click();
    }
    await page.evaluate(() => {
      const saved = snapshot;
      const time = Math.floor(Date.now()/1000)-60;
      snapshot = {...saved,
        burns: {since: 1, asOf: time, rows: [{tx:'a',tokenAmount:'0.500000001'}]},
        zeroBurns: {since: 1, asOf: time, rows: [
          {tx:'A',tokenAmount:'0.500000001',method:'zero'},
          {tx:'b',tokenAmount:'0.25',method:'zero'},
        ]},
        rates: {rows: [[time-60,2]]},
        trades: {asOf: time, rows: [{tx:'c',pool:saved.methodology.primary_pool,time,quote:'TON',ton:'2',tokenAmount:'1'}]},
      };
      renderBurnSummary();
      snapshot = saved;
    });
    assert.deepEqual(await page.locator('#burnAmounts strong').allTextContents(), ['0.25 JVT','0.500000001 JVT','0.750000001 JVT']);
    assert.equal(await page.locator('#burnAmounts dd .flagFace').count(), 3);
    assert.deepEqual(await page.locator('#burnAmounts dd small').allTextContents(), ['≈ 1.00 USD','≈ 2.00 USD','≈ 3.00 USD']);
    assert.deepEqual(errors, []);
    console.log(`${width}px RU/EN OK`);
  } finally {
    await page.close();
  }
}

(async () => {
  const browser = await chromium.launch({executablePath: process.env.CHROME_BIN, args: ['--no-sandbox']});
  try {
    for (const width of [320, 390, 800, 1280]) await verifyPage(browser, width);
  } finally {
    await browser.close();
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
