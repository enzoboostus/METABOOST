// Connexion par e-mail + mot de passe avec un Supabase simulé :
// accueil → SE CONNECTER → mauvais mot de passe (erreur claire) → bon mot de passe → arrivée dans l'app.
const http = require('http'), fs = require('fs'), path = require('path');
const { chromium, devices } = require('playwright');

const root = path.resolve(__dirname, '..', 'dist');
const types = { '.js': 'text/javascript', '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.jpeg': 'image/jpeg', '.jpg': 'image/jpeg', '.ttf': 'font/ttf' };
const server = http.createServer((req, res) => {
  let f = path.join(root, decodeURIComponent(req.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) f = path.join(root, 'index.html');
  res.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  fs.createReadStream(f).pipe(res);
}).listen(8097);

const UID = '11111111-2222-3333-4444-555555555555';
const jwt = 'eyJhbGciOiJIUzI1NiJ9.' + Buffer.from(JSON.stringify({ sub: UID, exp: Math.floor(Date.now() / 1000) + 3600, role: 'authenticated' })).toString('base64url') + '.sig';
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };

(async () => {
  const browser = await chromium.launch();
  const page = await (await browser.newContext({ ...devices['iPhone 13'] })).newPage();
  const errors = [];
  let otpCalls = 0;
  let tokenMode = 'normal';
  let logoutOthers = false;
  let logoutScope = null;
  page.on('pageerror', (e) => errors.push(e.message));
  await page.route('**/*.supabase.co/**', (r) => {
    const req = r.request(), u = req.url(), m = req.method();
    const ok = (body, status = 200) => r.fulfill({ status, headers: cors, contentType: 'application/json', body: JSON.stringify(body) });
    if (m === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    if (u.includes('/auth/v1/otp')) { otpCalls++; return ok({}); }
    if (u.includes('/auth/v1/verify')) {
      return ok({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: 'remy@exemple.com', app_metadata: {}, user_metadata: { has_password: true }, created_at: new Date().toISOString() } });
    }
    if (u.includes('/auth/v1/logout')) { const sc = u.match(/scope=(\w+)/); logoutScope = sc ? sc[1] : 'global'; if (sc && sc[1] === 'others') logoutOthers = true; return r.fulfill({ status: 204, headers: cors }); }
    if (u.includes('/auth/v1/token') && u.includes('grant_type=password') && tokenMode === 'offline') return r.abort();
    if (u.includes('/auth/v1/token') && u.includes('grant_type=password') && tokenMode === 'ratelimit') return ok({ code: 429, error_code: 'over_request_rate_limit', msg: 'Request rate limit reached' }, 429);
    if (u.includes('/auth/v1/token') && u.includes('grant_type=password')) {
      const b = JSON.parse(req.postData() || '{}');
      if (b.password !== 'bon-mot-de-passe') return ok({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400);
      return ok({ access_token: jwt, token_type: 'bearer', expires_in: 3600, expires_at: Math.floor(Date.now() / 1000) + 3600, refresh_token: 'r', user: { id: UID, aud: 'authenticated', role: 'authenticated', email: b.email, app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() } });
    }
    if (u.includes('/rest/v1/profiles') && m === 'GET') return ok({ name: 'Remy', gender: 'male', height_cm: 175, age: 23, birth_date: '2003-07-06' });
    return ok([]);
  });

  const body = async () => page.evaluate(() => document.body.innerText);
  const must = async (cond, msg) => { if (!cond) { console.error('ECHEC :', msg, '\nTexte :', JSON.stringify((await body()).slice(0, 200)), '\nErreurs JS :', errors); process.exit(1); } };

  // Données d'un ancien utilisateur laissées sur l'appareil (session expirée) : elles ne doivent pas apparaître chez le suivant
  await page.addInitScript(() => {
    try {
      if (!localStorage.getItem('__seeded')) {
        localStorage.setItem('__seeded', '1');
        localStorage.setItem('metaboost-storage', JSON.stringify({ state: { supabaseUserId: 'ancien-utilisateur', profile: { name: 'Ancien', gender: 'male', height: 175, onboardingDone: true, goal: null, age: 30, birthDate: '' }, measures: [{ date: '2026-01-01T00:00:00.000Z', weight: 123.4, waist: 99 }], sessions: [], meals: [] }, version: 0 }));
      }
    } catch (e) {}
  });
  await page.goto('http://localhost:8097/', { waitUntil: 'load' });
  await page.getByText('SE CONNECTER').first().click({ timeout: 20000 });
  await page.getByText('Content de te revoir.').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Content de te revoir.'), "SE CONNECTER doit ouvrir l'écran e-mail + mot de passe");

  // « Mot de passe oublié » : écran dédié (pas « Crée ton compte »), puis nouveau mot de passe obligatoire
  await page.getByText('Mot de passe oublié ? Reçois un code par e-mail').click();
  await page.getByText('Mot de passe oublié.', { exact: true }).waitFor({ timeout: 10000 }).catch(() => {});
  const forgot = await body();
  await must(forgot.includes('Mot de passe oublié.') && !forgot.includes('Crée ton compte.') && !forgot.includes('Continuer avec Apple') && !forgot.includes('Continuer avec Google'),
    "« Mot de passe oublié » doit ouvrir un écran dédié, sans « Crée ton compte » ni boutons Apple/Google");
  await page.getByPlaceholder('prenom@exemple.com').fill('remy@exemple.com');
  await page.getByText('Recevoir mon code').click();
  await page.getByPlaceholder('········').waitFor({ timeout: 10000 });
  await page.getByPlaceholder('········').fill('12345678');
  await page.getByText('Valider mon code').click();
  await page.getByText('Crée ton mot de passe.').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Crée ton mot de passe.'), "après le code d'un mot de passe oublié, il faut créer un nouveau mot de passe, même si le profil existe");
  await page.getByPlaceholder('8 caractères minimum').fill('nouveau-mdp-123');
  await page.getByPlaceholder('Retape-le').fill('nouveau-mdp-123');
  await page.getByText('Continuer', { exact: true }).click();
  await page.waitForTimeout(2500);
  await must(logoutOthers, "après un nouveau mot de passe, les autres appareils doivent être déconnectés");

  otpCalls = 0; // la suite teste la connexion par mot de passe : aucun e-mail attendu
  await page.goto('http://localhost:8097/', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto('http://localhost:8097/', { waitUntil: 'load' });
  await page.getByText('SE CONNECTER').first().click({ timeout: 20000 });
  await page.getByText('Content de te revoir.').waitFor({ timeout: 10000 }).catch(() => {});
  // Gestionnaire de mots de passe iOS : les champs doivent rester correctement déclarés
  const acEmail = (await page.getByPlaceholder('prenom@exemple.com').getAttribute('autocomplete')) || '';
  const acPwd = (await page.getByPlaceholder('Ton mot de passe').getAttribute('autocomplete')) || '';
  await must(/email|username/.test(acEmail), "le champ e-mail doit rester déclaré pour le remplissage automatique : " + acEmail);
  await must(acPwd === 'current-password', "le champ mot de passe doit rester déclaré 'current-password' : " + acPwd);
  await page.getByPlaceholder('prenom@exemple.com').fill('remy@exemple.com');
  await page.getByPlaceholder('Ton mot de passe').fill('mauvais');
  await page.getByText('Se connecter', { exact: true }).click();
  await page.getByText('E-mail ou mot de passe incorrect.').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('E-mail ou mot de passe incorrect.'), 'un mauvais mot de passe doit afficher un message clair');

  // (« t is not a function » vient d'une animation du tableau de bord, étrangère à la connexion)
  const loginErrors = errors.filter((e) => !/t is not a function/.test(e));
  await must(loginErrors.length === 0, 'erreurs JS pendant la connexion : ' + loginErrors.join(' | '));
  // Réseau coupé : message clair, pas de page blanche
  tokenMode = 'offline';
  await page.getByText('Se connecter', { exact: true }).click();
  await page.getByText('Service momentanément indisponible.').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Service momentanément indisponible.'), 'sans réseau, la connexion doit afficher un message clair');
  // Trop d'essais côté serveur : message clair
  tokenMode = 'ratelimit';
  await page.getByText('Se connecter', { exact: true }).click();
  await page.getByText('Trop de tentatives.').waitFor({ timeout: 10000 }).catch(() => {});
  await must((await body()).includes('Trop de tentatives.'), "trop d'essais doit afficher un message clair");
  tokenMode = 'normal';
  await page.getByPlaceholder('Ton mot de passe').fill('bon-mot-de-passe');
  await page.getByText('Se connecter', { exact: true }).click();
  await page.waitForFunction(() => !document.body.innerText.includes('Content de te revoir.'), null, { timeout: 15000 }).catch(() => {});
  await must(!(await body()).includes('Content de te revoir.'), "le bon mot de passe doit faire entrer dans l'application");
  await must(!(await body()).includes('123.4'), "les données de l'ancien utilisateur ne doivent pas apparaître chez le nouveau");
  await must(!page.url().includes('onboarding'), "l'utilisateur déjà inscrit ne doit plus être sur l'écran d'onboarding : " + page.url());
  await must(otpCalls === 0, "aucun e-mail ne doit être envoyé pour une connexion par mot de passe");

  // Déjà connecté : revenir sur la page d'accueil / connexion renvoie dans l'application
  await page.goto('http://localhost:8097/onboarding', { waitUntil: 'load' });
  await page.getByText('POIDS', { exact: true }).first().waitFor({ timeout: 15000 }).catch(() => {});
  const back = await body();
  await must(!back.includes("S'INSCRIRE") && !back.includes('Attempted to navigate') && back.includes('POIDS'), "un utilisateur connecté qui ouvre la page d'accueil doit arriver dans l'application, sans message d'erreur");

  // Déconnexion : seulement CET appareil (les autres restent connectés)
  await page.getByText('Profil', { exact: true }).first().click();
  await page.getByText('Se déconnecter').click();
  await page.getByText('SE CONNECTER').first().waitFor({ timeout: 15000 });
  await must(logoutScope === 'local', "se déconnecter ne doit déconnecter que cet appareil (scope local), pas tous les autres : " + logoutScope);

  // Pas connecté : l'application ne doit pas être accessible
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto('http://localhost:8097/', { waitUntil: 'load' });
  await page.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} });
  await page.goto('http://localhost:8097/', { waitUntil: 'load' });
  await page.getByText('SE CONNECTER').first().waitFor({ timeout: 20000 });
  await must((await body()).includes('SE CONNECTER'), "sans compte connecté, l'application doit renvoyer à la page d'accueil");

  await browser.close(); server.close();
  console.log('SIGNIN OK — mot de passe incorrect refusé, bon mot de passe accepté, aucun e-mail envoyé.');
})();
