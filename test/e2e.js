const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const D = process.env.SHOTS || '.';
const URL = 'http://localhost:3112';
(async () => {
  const b = await chromium.launch(); const ctx = await b.newContext({ viewport: { width: 1366, height: 900 } });
  const p = await ctx.newPage(); const errors = [];
  p.on('pageerror', e => errors.push('pageerror: ' + e.message)); p.on('console', m => m.type() === 'error' && errors.push('console: ' + m.text()));
  const step = (s) => console.log('✔', s);
  await p.goto(URL); await p.evaluate(() => localStorage.clear()); await p.reload();
  await p.waitForSelector('.chainbar');
  await p.waitForFunction(() => !/Conectando/.test(document.querySelector('.chainbar').textContent));
  assert.match(await p.textContent('.chainbar'), /simulado/); step('barra de red indica modo simulado');
  await p.screenshot({ path: D + '/e1-home.png', fullPage: true });

  // --- Donante ---
  await p.getByRole('button', { name: /Ver proyecto y aportar/ }).first().click();
  await p.getByLabel('Monto del aporte').fill('5000');
  await p.getByRole('button', { name: /Aportar al escrow/ }).click();
  assert.match(await p.textContent('.form-err'), /mínimo/); step('rechaza aporte menor al mínimo');
  await p.getByLabel('Monto del aporte').fill('2000000');
  await p.getByRole('button', { name: /Aportar al escrow/ }).click();
  assert.match(await p.textContent('.form-err'), /solo necesita/); step('rechaza aporte mayor a la meta');
  await p.getByLabel('Monto del aporte').fill('600000');
  await p.getByPlaceholder('Donante anónimo').fill('Ana');
  await p.getByRole('button', { name: /Aportar al escrow/ }).click();
  await p.waitForSelector('#certificate');
  assert.match(await p.textContent('#certificate'), /Gracias, Ana/); assert.match(await p.textContent('#certificate'), /\$600\.000 COP/);
  step('aporte de $600.000 -> certificado emitido'); await p.screenshot({ path: D + '/e2-cert.png' });
  await p.keyboard.press('Escape');
  await p.waitForSelector('#certificate', { state: 'detached' });
  assert.equal(await p.locator('.trans-grid').count(), 1); step('Escape cierra solo el modal de encima');
  assert.match(await p.textContent('.trans-grid'), /\$600\.000 COP/); step('transparencia: entró $600.000');
  await p.getByLabel('Monto del aporte').fill('400000'); await p.getByRole('button', { name: /Aportar al escrow/ }).click();
  await p.waitForSelector('#certificate'); await p.keyboard.press('Escape');
  assert.match(await p.textContent('.trans-grid'), /\$1\.000\.000 COP/); assert.equal(await p.getByLabel('Monto del aporte').count(), 0); step('segundo aporte: meta alcanzada, formulario oculto');
  await p.screenshot({ path: D + '/e3-modal.png' });
  await p.keyboard.press('Escape');

  // --- Organización: evidencia ---
  await p.getByRole('button', { name: 'Mi organización' }).click();
  await p.getByRole('button', { name: 'Enviar evidencia' }).first().click();
  assert.match(await p.textContent('.notice'), /Agrega una descripción/); step('exige evidencia no vacía');
  await p.getByLabel(/Descripción de evidencia Compra de tambores/).fill('Factura de 4 tambores y foto del taller');
  await p.getByRole('button', { name: 'Enviar evidencia' }).first().click();
  await p.waitForSelector('.pill.st-review'); step('evidencia enviada -> En revisión');
  await p.screenshot({ path: D + '/e4-org.png', fullPage: true });

  // --- Fundación: devolver, reenviar, aprobar ---
  await p.getByRole('button', { name: /Panel de fundación/ }).click();
  await p.getByLabel('Motivo de devolución').fill('Falta la foto de la factura');
  await p.getByRole('button', { name: 'Devolver' }).click();
  await p.getByRole('button', { name: 'Mi organización' }).click();
  assert.match(await p.textContent('.mm-evidence.bad'), /Falta la foto/); step('devolución visible para la organización');
  await p.getByLabel(/Descripción de evidencia Compra de tambores/).fill('Factura escaneada y foto de los tambores');
  await p.getByRole('button', { name: 'Enviar evidencia' }).first().click();
  await p.getByRole('button', { name: /Panel de fundación/ }).click();
  await p.screenshot({ path: D + '/e5-foundation.png', fullPage: true });
  await p.getByRole('button', { name: /Aprobar y liberar/ }).click();
  await p.waitForSelector('.notice.ok'); assert.match(await p.textContent('.notice'), /\$500\.000 COP pasaron del escrow/); step('aprobación libera $500.000 del escrow');
  const stats = await p.textContent('.stats'); assert.match(stats, /\$500\.000 COP liberados/); step('estadísticas actualizadas');

  // --- Sin fondos: no se puede liberar ---
  await p.getByRole('button', { name: 'Mi organización' }).click();
  await p.getByLabel('Organización', { exact: true }).selectOption('o2');
  await p.getByLabel(/Descripción de evidencia Señalización/).fill('Fotos de la señalización instalada');
  await p.getByRole('button', { name: 'Enviar evidencia' }).first().click();
  await p.getByRole('button', { name: /Panel de fundación/ }).click();
  await p.getByRole('button', { name: /Aprobar y liberar/ }).click();
  await p.waitForSelector('.notice.err'); assert.match(await p.textContent('.notice'), /no hay fondos suficientes/i); step('no libera sin fondos en el escrow');

  // --- Recorrido de una organización nueva: formación -> sello -> campaña ---
  await p.getByRole('button', { name: 'Mi organización' }).click();
  await p.getByLabel('Organización', { exact: true }).selectOption('o3');
  assert.equal(await p.getByRole('button', { name: /Completa los 3 módulos/ }).isDisabled(), true); step('sello bloqueado hasta completar módulos');
  await p.getByRole('button', { name: 'Marcar como completado' }).click();
  await p.getByRole('button', { name: 'Solicitar Sello Renova' }).click();
  assert.equal(await p.getByRole('button', { name: /Nueva campaña/ }).isDisabled(), true); step('sin sello no puede publicar');
  await p.getByRole('button', { name: /Panel de fundación/ }).click();
  await p.getByRole('button', { name: 'Otorgar Sello Renova' }).click();
  await p.waitForSelector('.notice.ok'); assert.match(await p.textContent('.notice'), /Sello Renova otorgado a Colectivo Manglar Vivo/); step('fundación otorga el sello');
  await p.getByRole('button', { name: 'Mi organización' }).click();
  await p.getByLabel('Organización', { exact: true }).selectOption('o3');
  await p.getByRole('button', { name: /Nueva campaña/ }).click();
  await p.getByRole('button', { name: /caso de los tambores/ }).click();
  await p.getByRole('button', { name: /Publicar campaña/ }).click();
  await p.waitForSelector('.trans-grid'); assert.match(await p.textContent('.modal'), /Meta \$1\.000\.000 COP/); step('campaña publicada con escrow y 3 hitos');
  await p.screenshot({ path: D + '/e6-newproject.png' });
  await p.keyboard.press('Escape');
  await p.getByRole('button', { name: 'Explorar proyectos' }).click();
  assert.equal(await p.locator('.project-card').count(), 3); step('aparece en Explorar (3 proyectos)');

  // --- Persistencia ---
  await p.reload(); await p.waitForSelector('.project-card');
  assert.equal(await p.locator('.project-card').count(), 3); assert.match(await p.textContent('.stats'), /\$1\.000\.000 COP/); step('el estado persiste al recargar');

  // --- Móvil: sin scroll horizontal ---
  const m = await ctx.newPage(); await m.setViewportSize({ width: 390, height: 800 }); await m.goto(URL); await m.waitForSelector('.project-card');
  for (const t of ['Explorar proyectos', 'Mi organización', 'Panel de fundación']) {
    await m.getByRole('button', { name: new RegExp(t) }).first().click();
    const over = await m.evaluate(() => document.documentElement.scrollWidth - window.innerWidth); assert.ok(over <= 1, `scroll horizontal en móvil (${t}): ${over}px`);
  }
  step('móvil sin desbordes horizontales'); await m.screenshot({ path: D + '/e7-mobile.png', fullPage: true });
  assert.deepEqual(errors.filter(e => !/fonts\.googleapis|Failed to load resource/.test(e)), [], 'errores de consola'); step('sin errores de consola');
  await b.close(); console.log('\nTODO OK');
})().catch(e => { console.error('\nFALLÓ:', e.message.split('\n').slice(0, 8).join('\n')); process.exit(1); });
