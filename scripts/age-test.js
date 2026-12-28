// L'âge est calculé depuis la date de naissance et la date du jour (horloge simulée), jamais figé.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');

const root = path.resolve(__dirname, '..', 'dist');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8093);

const UID = '11111111-2222-3333-4444-555555555555';
const far = Math.floor(Date.now() / 1000) + 10 * 24 * 3600; // jeton valable 10 jours (l'horloge simulée avance)
const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ sub: UID, exp: far, role: 'authenticated' })).toString('base64url') + '.sig';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

async function runCase(browser, { today, d, m, y, skip }) {
  const context = await browser.newContext({ ...devices['iPhone 13'] });
  // On ne simule que « la date d'aujourd'hui » (new Date()) ; le temps réel continue pour les animations
  await context.addInitScript((iso) => {
    const RealDate = Date;
    const fixed = new RealDate(iso).getTime();
    class FakeDate extends RealDate {
      constructor(...a) { if (a.length === 0) super(fixed); else super(...a); }
    }
    globalThis.Date = FakeDate;
  }, today);
  const page = await context.newPage();
  let upsert = null;
  const measureWrites = [];
  await page.route('**/*.supabase.co/**', (r) => {
    const req = r.request(), u = req.url(), mth = req.method();
    const ok = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (mth === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.includes('/auth/v1/token') && u.includes('grant_type=password')) return ok({ access_token: jwt, token_type: 'bearer', expires_in: 864000, expires_at: far, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 'age@exemple.com', app_metadata: {}, user_metadata: {}, created_at: '2026-01-01T00:00:00Z' } });
    if (u.includes('/rest/v1/body_measures') && mth === 'POST') { measureWrites.push(req.postData()); return ok([], 201); }
    if (u.includes('/rest/v1/profiles')) {
      if (mth === 'GET') return ok({ code: 'PGRST116', details: '0 rows', hint: null, message: 'no rows' }, 406);
      upsert = JSON.parse(req.postData()); return ok([], 201);
    }
    return ok([]);
  });
  await page.goto('http://localhost:8093/', { waitUntil: 'load' });
  await page.getByText('SE CONNECTER').first().click({ timeout: 20000 });
  await page.getByPlaceholder('prenom@exemple.com').fill('age@exemple.com');
  await page.getByPlaceholder('Ton mot de passe').fill('motdepasse1');
  await page.getByText('Se connecter', { exact: true }).click();
  await page.getByText('Bienvenue sur').waitFor({ timeout: 15000 });
  await page.getByPlaceholder('Ton prénom').fill('Essai');
  const sel = page.locator('select');
  if (d) await sel.nth(0).selectOption(d);
  if (m) await sel.nth(1).selectOption(m);
  if (y) await sel.nth(2).selectOption(y);
  await page.getByText('Continuer', { exact: true }).click();
  await page.waitForTimeout(2500);
  const text = await page.evaluate(() => document.body.innerText);
  if (skip) {
    await page.getByText("Passer pour l'instant").click();
    await page.waitForTimeout(2500);
  }
  await context.close();
  return { upsert, text, measureWrites };
}

(async () => {
  const browser = await chromium.launch();
  const fail = (msg, extra) => { console.error('ECHEC :', msg, extra ? JSON.stringify(extra) : ''); process.exit(1); };

  let r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '28', m: '12', y: '2000', skip: true });
  if (r.measureWrites.length !== 0) fail("« Passer pour l'instant » ne doit enregistrer aucune mesure inventée", r.measureWrites);
  if (!r.upsert || r.upsert.age !== 26 || r.upsert.birth_date !== '2000-12-28') fail("né le 28/12/2000, le 28/12/2026 : 26 ans attendus", r.upsert);
  if (/\b26 ans\b|\bÂge\b|\bage\b/i.test(r.text)) fail("l'âge ne doit être affiché nulle part", r.text.slice(0, 200));

  r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '29', m: '12', y: '2000' });
  if (!r.upsert || r.upsert.age !== 25) fail("né le 29/12/2000, le 28/12/2026 : 25 ans attendus (anniversaire pas encore passé)", r.upsert);

  r = await runCase(browser, { today: '2026-12-29T12:00:00', d: '29', m: '12', y: '2000' });
  if (!r.upsert || r.upsert.age !== 26) fail("même naissance, le lendemain (29/12/2026) : 26 ans attendus, l'âge doit suivre la date du jour", r.upsert);

  r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '31', m: '02', y: '2000' });
  if (r.upsert || !r.text.includes('pas valide')) fail('le 31 février doit être refusé sans rien enregistrer', { upsert: r.upsert });

  r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '', m: '', y: '' });
  if (r.upsert || !r.text.includes('Entre ta date de naissance')) fail('une date de naissance vide doit être refusée (obligatoire)', { upsert: r.upsert });

  r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '', m: '', y: '2000' });
  if (r.upsert || !r.text.includes('Complète ta date de naissance')) fail('une date incomplète doit être refusée sans rien enregistrer', { upsert: r.upsert });

  r = await runCase(browser, { today: '2026-12-28T12:00:00', d: '29', m: '12', y: '2026' });
  if (r.upsert || !r.text.includes('pas valide')) fail('une date de naissance dans le futur doit être refusée', { upsert: r.upsert });

  await browser.close(); server.close();
  console.log("AGE OK — âge calculé avec la date du jour, dates impossibles ou incomplètes refusées, âge jamais affiché.");
})();
