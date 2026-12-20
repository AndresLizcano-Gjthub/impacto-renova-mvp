const { chromium } = require('playwright');
const OUT = process.env.OUT || '/home/claude/vid';
(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 1280, height: 780 }, recordVideo: { dir: OUT, size: { width: 1280, height: 780 } } });
  const p = await ctx.newPage(); const w = (ms) => p.waitForTimeout(ms);
  await p.goto((process.env.APP_URL || 'http://localhost:3113')); await p.evaluate(() => localStorage.clear()); await p.reload(); await p.waitForSelector('.project-card'); await w(800);
  const cap = (t) => p.evaluate((t) => { let d = document.getElementById('cap'); if (!d) { d = document.createElement('div'); d.id = 'cap'; d.style.cssText = 'position:fixed;left:50%;bottom:22px;transform:translateX(-50%);z-index:99999;background:#10231dec;color:#fff;font:600 19px DM Sans,system-ui,sans-serif;padding:13px 24px;border-radius:12px;max-width:80%;text-align:center;box-shadow:0 8px 30px #0006;pointer-events:none'; document.body.appendChild(d); } d.textContent = t; }, t);
  const slow = async (loc, text) => { await loc.click(); await loc.pressSequentially(text, { delay: 45 }); };

  await cap('Impacto · Renova — de la capacitación al financiamiento, sobre Stellar'); await w(3500);
  await p.evaluate(() => window.scrollTo({ top: 520, behavior: 'smooth' })); await cap('Caso real: niños que bailan mientras recogen residuos necesitan $1.000.000'); await w(3500);
  await p.evaluate(() => window.scrollTo({ top: 0 }));

  await cap('1 · Fortalecimiento: la organización completa los módulos de Renova'); 
  await p.getByRole('button', { name: 'Mi organización' }).click(); await w(1000);
  await p.getByLabel('Organización', { exact: true }).selectOption('o3'); await w(1500);
  await p.getByRole('button', { name: 'Marcar como completado' }).click(); await w(1500);
  await cap('Con los 3 módulos completos puede solicitar el Sello Renova');
  await p.getByRole('button', { name: 'Solicitar Sello Renova' }).click(); await w(2500);

  await cap('2 · Habilitación: la fundación otorga el Sello (activo RENOVA en Stellar)');
  await p.getByRole('button', { name: /Panel de fundación/ }).click(); await w(2500);
  await p.getByRole('button', { name: 'Otorgar Sello Renova' }).click(); await p.waitForSelector('.notice.ok'); await w(2500);

  await cap('3 · Campaña: meta, presupuesto e hitos de pago ($500.000 + $250.000 + $250.000)');
  await p.getByRole('button', { name: 'Mi organización' }).click(); await w(800);
  await p.getByLabel('Organización', { exact: true }).selectOption('o3'); await w(800);
  await p.getByRole('button', { name: /Nueva campaña/ }).click(); await w(1200);
  await p.getByRole('button', { name: /caso de los tambores/ }).click(); await w(3000);
  await cap('Al publicar se crea un escrow propio: solo la fundación puede firmar'); 
  await p.getByRole('button', { name: /Publicar campaña/ }).click(); await p.waitForSelector('.trans-grid'); await w(3500);
  await p.keyboard.press('Escape'); await w(500);

  await cap('4 · Donación protegida: el aporte queda en el escrow');
  await p.getByRole('button', { name: 'Explorar proyectos' }).click(); await w(1000);
  await p.getByRole('button', { name: /Ver proyecto y aportar/ }).first().click(); await w(1500);
  await p.getByLabel('Monto del aporte').fill('600000'); await slow(p.getByPlaceholder('Donante anónimo'), 'Ana'); await w(800);
  await p.getByRole('button', { name: /Aportar al escrow/ }).click(); await p.waitForSelector('#certificate'); 
  await cap('La fundación emite el certificado de donación (sin datos personales en la cadena)'); await w(4000);
  await p.keyboard.press('Escape'); await w(600);
  await cap('5 · Transparencia: cuánto entró, cuánto se liberó y cuánto sigue protegido'); await w(4000);
  await p.keyboard.press('Escape'); await w(500);

  await cap('6 · Evidencia: la organización comprueba cada entregable');
  await p.getByRole('button', { name: 'Mi organización' }).click(); await w(800);
  await p.getByLabel('Organización', { exact: true }).selectOption('o3'); await w(800);
  await slow(p.getByLabel(/Descripción de evidencia Compra de tambores/), 'Factura de 4 tambores y foto del taller'); await w(800);
  await p.getByRole('button', { name: 'Enviar evidencia' }).first().click(); await w(2500);

  await cap('7 · La fundación revisa la evidencia: puede devolverla o aprobar');
  await p.getByRole('button', { name: /Panel de fundación/ }).click(); await w(3000);
  await cap('Al aprobar, el escrow paga a la organización y el hash de la evidencia viaja en la transacción');
  await p.getByRole('button', { name: /Aprobar y liberar/ }).click(); await p.waitForSelector('.notice.ok'); await w(4000);

  await cap('8 · Transparencia final: $500.000 liberados, el resto sigue protegido');
  await p.getByRole('button', { name: 'Ver detalle' }).first().click(); await w(1500);
  await p.locator('.modal').evaluate((m) => m.scrollTo({ top: 450, behavior: 'smooth' })); await w(4500);
  await cap('Cada paso verificable en Stellar testnet · Reciclando Sonrisas × Renova'); await w(3500);
  await ctx.close(); await b.close();
})().catch((e) => { console.error('FALLÓ', e.message.split('\n')[0]); process.exit(1); });
