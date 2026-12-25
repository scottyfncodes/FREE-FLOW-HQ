// Walks one customer through the whole business on a phone, then tries to break in as a crew member and as another company.
//   npm run build && npm run test:e2e            against a throwaway local database
//   BASE=https://… INVITES=url,url npm run test:e2e   against a deployment, with owner invite links for two throwaway companies
import { execFileSync, spawn } from 'node:child_process'
import { mkdirSync, rmSync } from 'node:fs'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
let pw; try { pw = require('playwright') } catch { pw = createRequire('/opt/node22/lib/node_modules/')('playwright') }
const { chromium, devices } = pw
const shots = process.env.SHOTS ?? '.data/e2e', port = process.env.PORT ?? '3211', local = !process.env.BASE
const base = process.env.BASE ?? `http://localhost:${port}`
rmSync(shots, { recursive: true, force: true }); mkdirSync(shots, { recursive: true })
const env = { ...process.env, DATABASE_URL_OWNER: 'postgres://postgres:postgres@localhost:5432/ffhq_e2e', DATABASE_URL: 'postgres://ffhq_app:ffhq_app@localhost:5432/ffhq_e2e', FILES_DIR: '', INSECURE_COOKIES: '1' }
let server, passed = 0
if (local) {
  execFileSync('bash', ['scripts/local-db.sh', 'ffhq_e2e', '--reset'], { env, stdio: 'ignore' })
  server = spawn(process.execPath, ['node_modules/next/dist/bin/next', 'start', '-p', port], { env, stdio: ['ignore', 'ignore', 'inherit'] })
  for (let i = 0; i < 60; i++) { if (await fetch(`${base}/login`).then((r) => r.ok, () => false)) break; await new Promise((r) => setTimeout(r, 250)) }
}
const invites = (process.env.INVITES ?? '').split(',')
const invite = (name) => (local ? execFileSync(process.execPath, ['scripts/invite.mjs', name, base, ...(name === 'E2E Gutters' ? ['free-flow-gutters'] : [])], { env }).toString().trim() : invites.shift())
const ok = (cond, what, extra = '') => { if (!cond) throw new Error(`FAILED: ${what} ${extra}`); passed++; console.log(`  ok  ${what}`) }
const step = (s) => console.log(`\n${s}`)
const browser = await chromium.launch(), errors = []
const person = async (opts) => { const c = await browser.newContext(opts); const p = await c.newPage(); p.setDefaultTimeout(local ? 5000 : 15000); p.on('pageerror', (e) => errors.push(`${p.url()} ${e.message}`)); p.on('console', (m) => m.type() === 'error' && !/40[34]/.test(m.text()) && errors.push(`${p.url()} ${m.text()}`)); return p }
const phone = devices['iPhone 13']
let page
/** Nothing off the side of the screen, and nothing too small for a thumb. */
const audit = async (p, name) => {
  await p.waitForLoadState('networkidle'); await p.screenshot({ path: `${shots}/${name}.png`, fullPage: true })
  const r = await p.evaluate(() => { const w = document.documentElement.clientWidth; return { over: document.documentElement.scrollWidth - w, small: [...document.querySelectorAll('button, a.btn, a.row, a.chip, select, input:not([type=hidden]):not([type=checkbox]):not([type=radio])')].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && !e.classList.contains('link') && !e.closest('.sr') && b.height < 40 }).map((e) => `${e.tagName}.${e.className}:${Math.round(e.getBoundingClientRect().height)} ${e.textContent.slice(0, 20)}`) } })
  ok(r.over <= 0 && !r.small.length, `${name} fits the phone, targets are thumb sized`, JSON.stringify(r))
}
const join = async (p, url, name, email) => {
  await p.goto(url); await p.getByLabel('Your name').fill(name); await p.getByLabel('Email').fill(email); await p.getByLabel('Password').fill('correct horse battery'); await p.getByRole('button', { name: 'Create account' }).click()
  await p.getByText('Save your recovery code').waitFor(); await p.getByText('I’ve saved this code').click(); await p.getByRole('button', { name: 'Continue' }).click()
}
/** The words on the page once it has really loaded, not while the skeleton is up. */
const words = async (p) => { await p.locator('h1').first().waitFor(); return p.locator('body').innerText() }
const sheet = (p) => p.locator('dialog[open]')
const run = Date.now().toString(36)
try {
  step('Set up the company')
  page = await person({ ...phone, permissions: ['clipboard-read', 'clipboard-write'] })
  await join(page, invite('E2E Gutters'), 'Pat Owner', `owner-${run}@example.com`)
  await page.getByText('Get set up').waitFor(); await audit(page, '01-first-day')
  ok(await page.getByText('Nothing waiting on you').isVisible(), 'a new company starts empty, with no sample figures')
  await page.goto(`${base}/pricebook`); await page.getByRole('button', { name: 'Pick what I install' }).first().click()
  await sheet(page).getByText('5" K-style').click(); await sheet(page).getByText('2×3" rectangular').click(); await sheet(page).getByRole('button', { name: 'Add these' }).click()
  await page.waitForURL('**/pricebook/prices'); await page.locator('.pl-row').first().waitFor(); ok((await page.locator('.pl-row input').evaluateAll((l) => l.every((i) => i.value === ''))), 'starter items arrive without invented prices')
  const price = async (item, v) => { const row = page.locator('.pl-row').filter({ hasText: item }); for (const [k, x] of Object.entries(v)) await row.getByLabel(new RegExp(`^${k}`)).fill(String(x)) }
  await price('5" K-style aluminum gutter', { Cost: 2, Charge: 10, Labor: 1.5 }); await price('2×3" rectangular downspout', { Cost: 1.5, Charge: 8, Labor: 1 }); await price('rectangular elbow', { Cost: 2, Charge: 5 }); await price('end cap', { Cost: 1, Charge: 3 })
  await price('inside corner', { Cost: 7, Charge: 20 }); await price('outside corner', { Cost: 7, Charge: 20 }); await price('outlet', { Cost: 2, Charge: 0 }); await price('hidden hanger', { Cost: 0.5, Charge: 0, One: 2 }); await price('Remove & haul', { Cost: 0, Charge: 1, Labor: 0 })
  await audit(page, '03-prices'); await page.getByRole('button', { name: 'Save', exact: true }).click(); await page.getByText('Nothing to save').waitFor()
  await page.goto(`${base}/pricebook/rates`); await page.getByLabel('Labor rate').fill('30'); await page.getByLabel('Waste on footage').fill('5'); await audit(page, '04-rates'); await page.getByRole('button', { name: 'Save rates' }).click(); await page.getByText(/saved/i).first().waitFor(); await page.goto(`${base}/pricebook`); await audit(page, '02-pricebook'); ok((await words(page)).includes('$30.00/hr'), 'rates are saved')

  step('Lead to proposal')
  await page.goto(`${base}/leads/new`); await page.getByLabel('Name', { exact: true }).fill('Jo Homeowner'); await page.getByLabel('Phone').fill('5550100199'); await page.getByLabel('Street address').fill('12 Test Street'); await page.getByLabel('City').fill('Testville')
  await page.getByLabel('In their words').fill('Overflowing at the porch'); await page.getByText('Referral', { exact: true }).click(); await page.getByLabel('Who referred them?').fill('Sam Neighbor'); await page.getByRole('button', { name: 'Save lead' }).click()
  await page.waitForURL(/\/leads\/[0-9a-f-]{36}/); await audit(page, '05-lead')
  await page.getByRole('button', { name: 'Start an estimate' }).click(); await page.waitForURL(/\/estimates\/[0-9a-f-]{36}/); const estimate = page.url()
  const run1 = page.getByLabel(/^Feet of/); if (!(await run1.count())) await page.getByRole('button', { name: 'Add a run' }).click()
  await run1.first().fill('40'); await page.getByRole('button', { name: 'Add a run' }).click(); await run1.nth(1).fill('60')
  if (!(await page.getByLabel(/^How many,/).count())) await page.getByRole('button', { name: 'Add downspouts' }).click()
  await page.getByLabel(/^How many,/).fill('4'); await page.getByLabel(/^Feet each,/).fill('10'); await page.getByRole('textbox', { name: 'Elbows' }).fill('12'); await page.getByRole('textbox', { name: 'End caps' }).fill('4'); await page.getByRole('textbox', { name: 'Outlets' }).fill('4'); await page.getByRole('textbox', { name: 'Inside corners' }).fill('1')
  await audit(page, '06-measure'); await page.getByRole('button', { name: 'Price it' }).click()
  await page.getByLabel('Gutter', { exact: true }).selectOption({ label: '5" K-style aluminum gutter' }); await page.getByLabel('Downspout', { exact: true }).selectOption({ label: '2×3" rectangular downspout' })
  // Price: 100 ft × $10 + 40 ft × $8 + 12 × $5 + 4 × $3 + 1 × $20 = $1,412.
  // Cost with 5% waste on footage: 105 × $2 + 42 × $1.50 + 12 × $2 + 4 × $1 + $7 + 4 × $2 + 50 × $0.50 = $341, labor 100 × $1.50 + 40 × $1 = $190. Profit $881.
  await page.locator('.dock').getByText('$1,412.00').waitFor(); ok(true, 'the price matches the hand calculation: $1,412.00'); ok((await page.locator('.dock').innerText()).includes('$881 profit, 62.4%'), 'so does the profit: $881, 62.4%')
  await page.getByRole('button', { name: 'White', exact: true }).click(); await audit(page, '07-price')
  await page.getByRole('button', { name: 'Add option' }).click(); await page.getByLabel('Option name').fill('With removal'); await page.getByRole('tab', { name: 'Measure' }).click(); await page.getByLabel('Old gutter to remove').fill('100'); await page.getByRole('tab', { name: 'Price' }).click()
  await page.locator('.dock').getByText('$1,512.00').waitFor(); ok(true, 'a second option follows the same measurements: $1,512.00')
  await page.getByText('All changes saved').waitFor(); await page.reload(); await page.getByRole('tab', { name: 'Price' }).click(); await page.getByRole('button', { name: /With removal/ }).waitFor(); ok(true, 'the draft survives a reload')

  step('GutterVision')
  await page.goto(`${base}/vision`); await page.getByRole('button', { name: 'New preview' }).click()
  const pick = page.waitForEvent('filechooser'); await sheet(page).getByText('Take or choose a photo').click(); await (await pick).setFiles('db/demo/house.jpg'); await page.waitForURL(/\/vision\/[0-9a-f-]{36}/, { timeout: 20000 }); const visual = page.url()
  const scene = page.locator('.scene').first(); await scene.locator('img').first().waitFor(); await scene.scrollIntoViewIfNeeded(); const box = await scene.boundingBox()
  await page.mouse.move(box.x + box.width * 0.09, box.y + box.height * 0.447); await page.mouse.down(); await page.mouse.move(box.x + box.width * 0.4, box.y + box.height * 0.447, { steps: 4 }); await page.mouse.move(box.x + box.width * 0.56, box.y + box.height * 0.447, { steps: 4 }); await page.mouse.up()
  await page.getByRole('button', { name: 'Try colors' }).click(); await sheet(page).locator('.chip').first().click(); await page.getByLabel('Show on proposal').selectOption({ index: 1 }); await page.getByText('All changes saved').waitFor(); await page.getByText('Your customer sees this').waitFor(); await audit(page, '08-vision')

  step('The customer approves')
  await page.goto(estimate); await page.getByRole('tab', { name: 'Proposal' }).click(); await page.getByRole('button', { name: 'Finish & share' }).click(); await page.getByText('Ready to share').waitFor(); await audit(page, '09-share')
  const link = await page.locator('a[target=_blank][href*="/p/"]').first().getAttribute('href')
  const customer = await person({ ...phone }); await customer.goto(new URL(link, base).href); const seen = await words(customer)
  ok(seen.includes('$1,512.00') && seen.includes('See it on your house'), 'the proposal shows the options and the color preview'); ok(await customer.locator('.letterhead img').evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), 'the company logo is on the proposal'); ok(!/profit|your cost|markup|hanger/i.test(seen), 'no costs, profit or hidden items reach the customer')
  ok(await customer.locator('.scene img').first().evaluate((i) => i.decode().then(() => i.naturalWidth > 0)), 'the customer can load the photo without signing in')
  await customer.waitForTimeout(2200); await customer.getByText('Choose this option').nth(1).click(); await audit(customer, '10-proposal')
  await page.reload(); await page.getByText('They’ve opened it').waitFor(); ok(true, 'the owner sees that it was opened')
  await customer.getByLabel('Type your full name').fill('Jo Homeowner'); await customer.getByRole('button', { name: 'Approve proposal' }).click(); await customer.waitForTimeout(700); ok(await customer.getByRole('button', { name: 'Approve proposal' }).isVisible(), 'approval needs the agreement ticked')
  await customer.getByLabel(/I accept this proposal/).check(); await customer.getByRole('button', { name: 'Approve proposal' }).click(); await customer.getByText(/Approved/).first().waitFor(); await audit(customer, '11-approved')

  step('Job to paid')
  await page.goto(base); await page.getByText('Schedule Jo Homeowner').waitFor(); await page.getByRole('link', { name: 'Pick a date' }).click(); await page.waitForURL(/\/jobs\//); const job = page.url()
  await page.getByText('$1,512.00').first().waitFor(); ok(true, 'approval made the job at the approved price, with nothing re-entered')
  await page.getByRole('button', { name: 'Schedule it' }).click(); const day = await page.evaluate(() => new Intl.DateTimeFormat('en-CA').format(new Date())); await sheet(page).getByLabel('First day').fill(day); await sheet(page).getByLabel('Arrival time').fill('08:00'); await sheet(page).getByRole('button', { name: 'Save to schedule' }).click()
  await page.getByRole('button', { name: 'Start job' }).click(); await page.getByText('Under way').waitFor()
  const after = page.waitForEvent('filechooser'); await page.getByText('After', { exact: true }).click(); await (await after).setFiles('db/demo/house.jpg'); await page.locator('.photos img').first().waitFor({ timeout: 20000 }); const photo = new URL(await page.locator('.photos img').first().getAttribute('src'), base).href; ok(true, 'an after photo uploads from the phone')
  await page.getByRole('button', { name: 'Finish the job' }).click(); await sheet(page).getByText('The work is finished').click(); await sheet(page).getByRole('button', { name: 'Mark complete' }).click(); await page.getByText(/^Finished /).first().waitFor()
  await page.getByRole('button', { name: 'It all went as planned' }).click(); await sheet(page).getByRole('button', { name: 'Record as planned' }).click(); await page.getByText('It all went as planned').waitFor({ state: 'detached' })
  await page.getByRole('button', { name: 'Labor', exact: true }).click(); await sheet(page).getByLabel('Hours').fill('6'); await sheet(page).getByRole('button', { name: 'Save labor' }).click(); await page.getByText('Every cost is recorded').waitFor(); await audit(page, '12-job')
  const act = (await page.locator('tr.sum td').nth(2).innerText()).split('\n')[0]
  // Materials $341 as planned, labor 6 hr × $30 = $180.
  const cost = 1512 - Number(act.replace(/[$,]/g, '')); ok(cost === 521, 'actual profit is the price less recorded materials and labor', `${act}, cost ${cost}`)
  await page.getByRole('button', { name: 'New invoice' }).click(); await sheet(page).getByRole('button', { name: 'Draft invoice' }).click(); await page.waitForURL(/\/invoices\/[0-9a-f-]{36}/); const invoice = page.url()
  await page.getByRole('button', { name: /Finish|Issue/ }).first().click(); await page.getByText('$1,512.00 to collect').waitFor(); await audit(page, '13-invoice'); const bill = await page.locator('a[target=_blank][href*="/i/"]').first().getAttribute('href')
  await customer.goto(new URL(bill, base).href); await customer.getByText('$1,512.00 due').waitFor(); await audit(customer, '14-customer-invoice')
  const pay = async (n) => { await page.getByRole('button', { name: 'Record payment' }).click(); await sheet(page).getByLabel('Amount received').fill(n); await sheet(page).getByRole('button', { name: 'Save payment' }).click() }
  await pay('500'); await page.getByText('$1,012.00 to collect').waitFor(); ok(true, 'a part payment leaves the right balance')
  await page.goto(base); await page.locator('.figures').waitFor(); ok((await page.locator('.figures').innerText()).includes('$1,012'), 'Today shows what is still owed'); await page.goto(invoice); await pay('5000'); await page.waitForTimeout(800); await page.goto(invoice); await page.getByText('$1,012.00 to collect').waitFor(); ok(true, 'paying more than is owed is refused')
  await pay('1012'); await page.getByText('Paid in full').first().waitFor(); ok(true, 'the invoice is paid')
  await page.goto(base); await page.getByText('Ask Jo Homeowner for a review').waitFor(); await page.getByRole('button', { name: 'Ask', exact: true }).click(); await sheet(page).waitFor(); await audit(page, '15-review'); ok(true, 'the finished, paid job asks for a review')
  await page.goto(`${base}/numbers`); const n = await words(page); ok(n.includes('$1,512') && n.includes('Referral') && n.includes('Sam Neighbor'), 'Numbers ties revenue to the referral'); await audit(page, '16-numbers')
  await page.goto(`${base}/pipeline`); await audit(page, '17-pipeline'); ok(/Paid 1/.test((await words(page)).replace(/\n/g, ' ')), 'the pipeline ends at Paid')

  {
    step('Crew see the work, never the money')
    await page.goto(`${base}/settings/team`); await page.getByRole('button', { name: 'Invite someone' }).click(); await sheet(page).getByRole('button', { name: 'Create invite link' }).click(); const crewUrl = (await sheet(page).locator('.code').innerText()).trim()
    const crew = await person({ ...phone }); await join(crew, crewUrl, 'Alex Crew', `crew-${run}@example.com`); await crew.waitForURL(/schedule/); await crew.goto(job); await crew.getByText('Load list').waitFor(); const text = await words(crew)
    ok(text.includes('Jo Homeowner') && !text.includes('$'), 'crew see the job with no dollar figure on it'); await audit(crew, '18-crew-job')
    for (const u of ['/', '/numbers', '/invoices', '/pipeline', '/pricebook', '/settings/team', new URL(estimate).pathname, new URL(invoice).pathname]) { await crew.goto(base + u); ok(!(await words(crew)).includes('$') && new URL(crew.url()).pathname !== u, `crew are turned away from ${u.replace(/[0-9a-f-]{36}/, '…')}`) }
    const raw = await crew.request.get(job, { headers: { RSC: '1' } }).then((r) => r.text()); const leak = raw.replace(/viewBox\W+[\d ]+/g, '').match(/.{40}(1,?512\b|contract_total|unit_?cost|labor_rate).{40}/i); ok(raw.includes('Jo Homeowner') && !leak, 'no money hides in the page data sent to crew', leak?.[0])

    step('Another company sees nothing')
    const other = await person({ ...phone }); await join(other, invite('Rival Gutters'), 'Kim Rival', `rival-${run}@example.com`); await other.getByText('Get set up').waitFor()
    for (const u of [estimate, job, invoice, visual]) {
      await other.goto(u); await other.getByText(/isn’t here|not here|can’t find|couldn’t find/i).first().waitFor()
      const raw = await other.request.get(u).then((r) => r.text()); ok(!/Homeowner|Test Street|1,512|Front of the house/.test(raw + (await words(other))), `another company finds nothing at ${new URL(u).pathname.split('/')[1]}/…`)
    }
    ok((await other.request.get(photo)).status() === 404, 'another company can’t open the photo'); ok((await (await browser.newContext()).request.get(photo)).status() !== 200, 'a stranger can’t open the photo')
    await other.goto(`${base}/customers?q=Jo`); ok(!(await words(other)).includes('Homeowner'), 'search never crosses companies')
  }

  step('A form sent before the page has loaded')
  const plain = await person({ ...phone, javaScriptEnabled: false }), secret = 'typed-too-early'
  for (const [u, button] of [['/login', 'Sign in'], ['/recover', /password/i], ...(local ? [[new URL(invite('Early Gutters')).pathname, 'Create account']] : [])]) {
    await plain.goto(base + u); for (const f of await plain.locator('input:not([type=hidden])').all()) await f.fill(await f.getAttribute('type') === 'email' ? 'early@example.com' : secret)
    await plain.getByRole('button', { name: button }).click(); await plain.waitForLoadState()
    ok(!plain.url().includes('?') && await plain.getByRole('button', { name: button }).isVisible(), `${u.replace(/join.+/, 'join/…')} keeps the password out of the address and shows the form again`, plain.url())
  }
  ok(errors.length === 0, 'no errors in the browser', errors.join('\n'))
  console.log(`\n${passed} checks passed`)
} catch (e) { console.error(`\n${e.message}`); await page?.screenshot({ path: `${shots}/failure.png`, fullPage: true }); console.error('at', page?.url(), errors.slice(0, 5)); process.exitCode = 1 } finally { await browser.close(); server?.kill() }
