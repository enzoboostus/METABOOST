// Page d'aperçu : /onboarding?apercu=1 — « Bienvenue » + « Mesures », sans aucun enregistrement, et on recommence.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');

const root = path.resolve(__dirname, '..', 'dist');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8094);

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  const errors = [];
  const writes = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*.supabase.co/**', (r) => {
    const req = r.request();
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method())) writes.push(req.method() + ' ' + req.url());
    r.fulfill({ status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' }, contentType: 'application/json', body: '[]' });
  });
  const body = async () => page.evaluate(() => document.body.innerText);
  const must = async (cond, msg) => { if (!cond) { console.error('ECHEC :', msg, '\nTexte :', JSON.stringify((await body()).slice(0, 200)), '\nErreurs JS :', errors); process.exit(1); } };

  await page.goto('http://localhost:8094/onboarding?apercu=1', { waitUntil: 'load' });
  await page.getByText('Bienvenue sur').waitFor({ timeout: 20000 }).catch(() => {});
  let t = await body();
  await must(t.includes('Bienvenue sur') && t.includes('APERÇU'), "l'aperçu doit ouvrir « Bienvenue » avec le bandeau APERÇU");

  await page.getByText('Continuer', { exact: true }).click();
  await page.getByText('Entre ton prénom pour continuer.').waitFor({ timeout: 5000 }).catch(() => {});
  await must((await body()).includes('Entre ton prénom pour continuer.'), "sans prénom, l'aperçu doit bloquer comme la vraie inscription");

  await page.getByPlaceholder('Ton prénom').fill('Essai');
  await page.getByText('Continuer', { exact: true }).click();
  await page.getByText('Entre ta date de naissance pour continuer.').waitFor({ timeout: 5000 }).catch(() => {});
  await must((await body()).includes('Entre ta date de naissance pour continuer.'), "sans date de naissance, l'aperçu doit bloquer comme la vraie inscription");
  const sel = page.locator('select');
  await sel.nth(0).selectOption('15'); await sel.nth(1).selectOption('06'); await sel.nth(2).selectOption('1995');
  await page.getByText('Continuer', { exact: true }).click();
  await page.getByText('Tes mesures de départ').waitFor({ timeout: 10000 }).catch(() => {});
  await must(/Quelles sont\s+tes mesures/.test(await body()), "après le prénom, l'aperçu doit montrer « Quelles sont tes mesures ? »");
  // Listes déroulantes (poids, dixième, taille, ventre, cuisse, bras) et aucune valeur inventée
  await must((await page.locator('select').count()) === 6, "l'écran des mesures doit avoir 6 listes déroulantes (kilos, dixièmes, taille, ventre, cuisse, bras)");
  await must(/ventre/i.test(await body()) && /cuisse/i.test(await body()) && /bras/i.test(await body()) && /ticket/i.test(await body()), "ventre, cuisse, bras et le scan de ticket doivent rester sur l'écran");
  const mh = await page.evaluate(() => document.documentElement.scrollHeight <= window.innerHeight + 2 && document.body.scrollHeight <= window.innerHeight + 2);
  await must(mh, "l'écran des mesures doit tenir sur une seule page, sans défilement");
  await must((await page.locator('select').nth(0).inputValue()) === '' && (await page.locator('select').nth(2).inputValue()) === '', 'aucune mesure ne doit être pré-remplie');
  await page.getByText('Démarrer MetaBoost').click();
  await page.getByText('Renseigne ton poids et ta taille').waitFor({ timeout: 5000 }).catch(() => {});
  await must((await body()).includes('Renseigne ton poids et ta taille'), 'sans poids ni taille, « Démarrer » doit expliquer quoi remplir');

  // Bouton retour : revient à « Bienvenue » en gardant le prénom
  await page.getByLabel('Retour').click();
  await page.getByText('Bienvenue sur').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Bienvenue sur') && (await page.getByPlaceholder('Ton prénom').inputValue()) === 'Essai', 'le bouton retour doit revenir à « Bienvenue » en gardant ce qui a été saisi');
  await page.getByText('Continuer', { exact: true }).click();
  await page.getByText('Quelles sont').waitFor({ timeout: 10000 }).catch(() => {});
  await page.getByText("Passer pour l'instant").click();
  await page.getByText('Bienvenue sur').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Bienvenue sur'), "à la fin de l'aperçu, on doit revenir à « Bienvenue » pour recommencer");
  await must((await page.getByPlaceholder('Ton prénom').inputValue()) === '', 'le formulaire doit être vide pour recommencer');
  await must(writes.length === 0, "l'aperçu ne doit rien enregistrer : " + writes.join(' | '));

  await browser.close(); server.close();
  console.log("PREVIEW OK — Bienvenue, Mesures, retour au début, aucune donnée enregistrée.");
})();
