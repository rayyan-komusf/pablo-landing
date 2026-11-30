import { test, expect } from '@playwright/test';
const store = 'https://apps.apple.com/us/app/pablo-tu-compa%C3%B1ero-financiero/id6792320815';
async function offline(page) {
  const calls = [], errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === '127.0.0.1') return route.continue(); if (url.pathname === '/v1/auth/handoff') return route.fulfill({ json: { ticket: 'test-ticket', expires_at: '2030-01-01T00:00:00Z' } }); if (url.pathname === '/v1/auth/providers') return route.fulfill({ json: { password: true, google: { web: false, ios: false, android: false }, apple: false } });
    if (['app.usapablo.com', 'localhost'].includes(url.hostname) && url.pathname === '/auth/sesion') return route.fulfill({ contentType: 'text/html', body: '<p>Puente de sesión de prueba</p>' });
    if (url.pathname === '/v1/auth/signup') { calls.push(url.pathname); return route.fulfill({ status: 201, json: { user_id: 'test-user', verification_required: true, code_sent: true } }); }
    if (url.pathname === '/v1/auth/email/verify') { calls.push(url.pathname); return route.fulfill({ json: { access_token: 'test-access', access_expires_at: '2030-01-01T00:00:00Z', refresh_token: 'test-refresh', refresh_expires_at: '2030-01-01T00:00:00Z', user_id: 'test-user' } }); }
    if (url.pathname === '/v1/me') { calls.push(url.pathname); return route.fulfill({ json: {} }); }
    if (url.pathname.includes('/functions/')) calls.push(url.pathname);
    return route.abort();
  });
  return { calls, errors };
}
for (const width of [390, 1440]) {
  test(`landing muestra descargas sin bloque Gratis a ${width}px`, async ({ page }) => {
    const state = await offline(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto('/');
    await page.addStyleTag({ content: 'astro-dev-toolbar { display: none !important; }' });
    await expect(page.getByRole('link', { name: 'Descargar para iOS en App Store' })).toHaveAttribute('href', store);
    await expect(page.getByRole('img', { name: 'Google Play para Android: próximamente' })).toBeVisible();
    await expect(page.getByRole('region', { name: 'Empieza con lo esencial.' })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Seguir con Gratis', exact: true })).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    await page.screenshot({ path: `/tmp/pablo-audit-main-landing-${width}.png`, fullPage: false });
    expect(state.errors).toEqual([]);
  });
}
// Onboarding v2 (nov-2026): la cuenta va al inicio (Google o correo). Con
// correo, tras crearla pide el código de 6 dígitos (API de Go) y sigue «Lo que
// hace Pablo», nunca el pago. Google queda oculto mientras la API no lo active.
test('la cuenta con correo se crea al inicio y sigue con lo que hace Pablo, no con el pago', async ({ page }) => {
  const state = await offline(page);
  await page.goto('/onboarding');
  await page.waitForFunction(() => typeof window.pabloGoTo === 'function');
  // pabloNext no hace nada mientras dura la transición de pantalla.
  await expect.poll(async () => {
    await page.evaluate(() => window.pabloNext());
    return page.locator('[data-step="step-cuenta"]').getAttribute('class');
  }).toMatch(/active/);
  await expect(page.locator('[data-step="step-cuenta"]').getByRole('button', { name: 'Continuar con Google' })).toBeHidden();
  await page.locator('[data-step="step-cuenta"]').getByRole('button', { name: 'Continuar con correo' }).click();
  await expect(page.locator('#cuenta-nombre')).toBeVisible();
  await page.locator('#cuenta-nombre').fill('Prueba Gratis');
  await page.locator('#cuenta-correo').fill('prueba@example.test');
  await page.locator('#cuenta-password').fill('test-pass-123');
  await page.locator('#cuenta-crear-btn').click();
  await expect(page.locator('[data-step="step-cuenta-codigo"]')).toHaveClass(/active/);
  await page.locator('#codigo-input').fill('123456');
  await page.locator('#codigo-verificar-btn').click();
  await expect(page.locator('[data-step="step-hace-1"]')).toHaveClass(/active/);
  expect(page.url()).toContain('/onboarding');
  // Alta, código y apellido (PATCH /v1/me); sin meta-registro (lo manda la API) ni pagos.
  await expect.poll(() => state.calls).toEqual(['/v1/auth/signup', '/v1/auth/email/verify', '/v1/me']);
  expect(state.errors).toEqual([]);
});
test('el demo no traba: Continuar está activo sin mandar ningún gasto', async ({ page }) => {
  const state = await offline(page);
  await page.goto('/onboarding');
  await page.waitForFunction(() => typeof window.pabloGoTo === 'function');
  await page.evaluate(() => window.pabloGoTo('step-4'));
  const continuar = page.locator('[data-step="step-4"] .cta-footer .btn-primary');
  await expect(continuar).toBeEnabled();
  await expect.poll(async () => {
    await continuar.click();
    return page.locator('[data-step="step-lograr"]').getAttribute('class');
  }).toMatch(/active/);
  expect(state.errors).toEqual([]);
});
test('Premium: Seguir con Gratis entra a la app con la cuenta ya creada', async ({ page }) => {
  const state = await offline(page);
  await page.goto('/onboarding');
  await page.waitForFunction(() => typeof window.pabloSeguirGratis === 'function');
  await page.evaluate(() => {
    sessionStorage.setItem('pablo_plan_elegido', 'anual');
    sessionStorage.setItem('pablo_codigo_descuento', 'PREVIO');
    sessionStorage.setItem('pablo_sesion_tokens', JSON.stringify({ access_token: 'test-access', refresh_token: 'test-refresh' }));
    window.pabloGoTo('step-premium');
  });
  const next = page.waitForURL(/\/auth\/sesion\?plan=free/);
  await page.locator('[data-step="step-premium"]').getByRole('button', { name: 'Seguir con Gratis', exact: true }).click();
  await next;
  expect(page.url()).not.toContain('codigo=');
  expect(page.url()).toContain('ticket=test-ticket');
  expect(state.calls).toEqual([]);
  expect(state.errors).toEqual([]);
});
test('Premium: Continuar al pago lleva el plan a la app con el precio de oferta', async ({ page }) => {
  const state = await offline(page);
  await page.goto('/onboarding');
  await page.waitForFunction(() => typeof window.pabloGoTo === 'function');
  await page.evaluate(() => {
    sessionStorage.setItem('pablo_sesion_tokens', JSON.stringify({ access_token: 'test-access', refresh_token: 'test-refresh' }));
    window.pabloGoTo('step-premium');
  });
  const paso = page.locator('[data-step="step-premium"]');
  // El plan de 6 meses no existe aún en la app: se ve como «Muy pronto» y no se elige.
  await expect(paso.locator('[data-premium-plan="semestral"]')).toBeDisabled();
  await paso.locator('[data-premium-plan="anual"]').click();
  const next = page.waitForURL(/\/auth\/sesion\?plan=anual/);
  await paso.getByRole('button', { name: 'Continuar al pago' }).click();
  await next;
  expect(page.url()).not.toContain('precio=lista');
  expect(page.url()).toContain('ticket=test-ticket');
  expect(state.errors).toEqual([]);
});
test('iPhone muestra aviso de App Store y respeta Seguir en la web', async ({ browser }) => {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 }, userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148 Safari/604.1' });
  const page = await context.newPage(); await offline(page);
  await page.goto('http://127.0.0.1:4325/');
  const dialog = page.getByRole('dialog', { name: 'Tu dinero, contigo.' });
  await expect(dialog).toBeVisible({ timeout: 18_000 });
  await expect(dialog.getByRole('link', { name: 'Descargar para iOS' })).toHaveAttribute('href', store);
  await page.screenshot({ path: '/tmp/pablo-audit-ios-prompt-landing.png' });
  await dialog.getByRole('button', { name: 'Seguir en la web' }).click();
  await page.reload(); await page.waitForTimeout(2200);
  await expect(dialog).toBeHidden();
  await context.close();
});
