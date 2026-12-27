import { chromium } from 'playwright'
import { readFileSync, statSync } from 'node:fs'
import assert from 'node:assert/strict'
const built = JSON.parse(readFileSync('dist/loading-manifest.json'))
assert.equal(
  built.totalBytes,
  Object.values(built.files).reduce((a, b) => a + b),
)
for (const [path, size] of Object.entries(built.files)) assert.equal(size, statSync('dist' + path).size)
console.log('Build', built.totalBytes, built.count)
const url = 'http://127.0.0.1:5174'
const browser = await chromium.launch({ channel: 'chrome' })
try {
  const page = await browser.newPage({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  })
  page.on('pageerror', (e) => console.log(e.message))
  page.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 160))
  })
  await page.route('**/*', (route) => route.continue())
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  const data = await (await page.request.get(url + '/api/loading-manifest')).json()
  await page.waitForSelector('#boot', { state: 'detached', timeout: 15000 })
  await page.waitForSelector('#creation')
  const entries = await page.evaluate(() =>
    Object.fromEntries(
      performance
        .getEntriesByType('resource')
        .filter((e) => /\/(src|node_modules|@vite)\//.test(e.name))
        .map((e) => [new URL(e.name).pathname, e.decodedBodySize]),
    ),
  )
  console.log(
    'Development',
    data.totalBytes,
    data.count,
    Object.values(entries).reduce((a, b) => a + b),
    Object.keys(entries).length,
  )
  for (const path of new Set([...Object.keys(data.files), ...Object.keys(entries)]))
    if (data.files[path] !== entries[path]) console.log(path, data.files[path], entries[path])
  if (entries['/src/main.ts'] === 0)
    console.log(
      await page.evaluate(() =>
        performance
          .getEntriesByType('resource')
          .find((e) => e.name.endsWith('/src/main.ts'))
          ?.toJSON(),
      ),
    )
  assert.deepEqual(data.files, entries)
} finally {
  await browser.close()
}

// Delay a real module to inspect the first paint. Then interrupt it and retry.
const { preview } = await import('vite')
const { mkdtempSync, rmSync } = await import('node:fs')
const { join } = await import('node:path')
const { tmpdir } = await import('node:os')
const tmp = (process.env.REALM_DIR = mkdtempSync(join(tmpdir(), 'wind-load-')))
const server = await preview({ preview: { host: '127.0.0.1', port: 4312 } })
const chrome = await chromium.launch({ channel: 'chrome' })
try {
  for (const width of [1280, 844]) {
    const page = await chrome.newPage({
      viewport: { width, height: width === 844 ? 390 : 720 },
      isMobile: width === 844,
      hasTouch: width === 844,
    })
    await page.addInitScript(() => {
      new MutationObserver(() => {
        const el = document.getElementById('bootBytes')
        if (el) window.displayed = [el.textContent, document.getElementById('bootRate')?.textContent]
      }).observe(document, { childList: true, subtree: true })
    })
    const base = server.resolvedUrls.local[0]
    let interrupt
    const wait = new Promise((resolve) => (interrupt = resolve))
    await page.route(
      '**/assets/three-renderer*.js',
      async (route) => {
        await wait
        await route.abort()
      },
      { times: 1 },
    )
    await page.goto(base, { waitUntil: 'commit' })
    await page.waitForFunction(() => document.getElementById('bootSize')?.innerText.includes('bytes'))
    assert.ok((await page.innerText('#bootSize')).includes(built.totalBytes.toLocaleString('en-US')))
    await page.waitForTimeout(310)
    await page.screenshot({ path: 'playtest/loading-' + width + '.png' })
    const before = await page.evaluate(() =>
      Object.fromEntries(
        performance
          .getEntriesByType('resource')
          .filter((e) => e.name.includes('/assets/'))
          .map((e) => [new URL(e.name).pathname, e.decodedBodySize]),
      ),
    )
    interrupt()
    await page.click('#bootRetry', { timeout: 6000 })
    await page.waitForSelector('#creation')
    await page.waitForSelector('#boot', { state: 'detached' })
    const delivered = await page.evaluate(() =>
      Object.fromEntries(
        performance
          .getEntriesByType('resource')
          .filter((e) => e.name.includes('/assets/'))
          .map((e) => [new URL(e.name).pathname, e.decodedBodySize]),
      ),
    )
    console.log(await page.evaluate(() => window.displayed))
    for (const [path, size] of Object.entries(delivered)) if (!size) delivered[path] = before[path]
    assert.deepEqual(delivered, built.files)
    const text = await page.evaluate(() => window.displayed[0])
    const size = (built.totalBytes / 1000).toFixed(2) + ' KB'
    assert.ok(text.includes(size + ' / ' + size))
    console.log(width, 'retry and measured bytes OK')
    await page.close()
  }
} finally {
  await chrome.close()
  await server.close()
  rmSync(tmp, { recursive: true, force: true })
}
