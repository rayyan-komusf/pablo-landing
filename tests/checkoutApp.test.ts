import { test } from "node:test";
import assert from "node:assert/strict";
import { destinoPagoPablo } from "../src/lib/checkoutApp.ts";
for (const plan of ["semanal", "mensual", "anual"]) test(`checkout ${plan} goes to authenticated app`, () => {
  const url = new URL(destinoPagoPablo(plan, "?utm_source=instagram&utm_campaign=septiembre"));
  assert.equal(url.origin, "https://app.usapablo.com"); assert.equal(url.pathname, "/pricing");
  assert.equal(url.searchParams.get("plan"), plan); assert.equal(url.searchParams.get("utm_source"), "instagram");
  assert.equal(url.hash, "");
});
test("con pase de sesión: ticket y next en el fragmento, nunca tokens ni ticket en la query", () => {
  const url = new URL(destinoPagoPablo("mensual", "?utm_content=ad", "OLD50", "tkt-123"));
  assert.equal(url.pathname, "/auth/sesion"); assert.equal(url.searchParams.get("codigo"), "OLD50");
  assert.equal(url.searchParams.get("ticket"), null);
  assert.equal(url.searchParams.get("access_token"), null);
  const hash = new URLSearchParams(url.hash.slice(1));
  assert.equal(hash.get("ticket"), "tkt-123");
  assert.equal(hash.get("access_token"), null);
  assert.equal(hash.get("next"), "/pricing?plan=mensual&continuar=1&codigo=OLD50");
});
test("untrusted plan and search cannot change payment destination", () => {
  const url = new URL(destinoPagoPablo("https://attacker.test", "?redirect=https://attacker.test"));
  assert.equal(url.origin, "https://app.usapablo.com"); assert.equal(url.searchParams.get("plan"), "mensual");
  assert.equal(url.searchParams.get("redirect"), null);
});
test("fuera de pauta el destino lleva precio=lista (también en next); en pauta, no", () => {
  const organico = new URL(destinoPagoPablo("anual", "", "", "t", false));
  assert.equal(organico.searchParams.get("precio"), "lista");
  const hash = new URLSearchParams(organico.hash.slice(1));
  assert.equal(hash.get("ticket"), "t");
  assert.equal(hash.get("next"), "/pricing?plan=anual&continuar=1&precio=lista");
  assert.equal(new URL(destinoPagoPablo("anual", "", "", null, true)).searchParams.get("precio"), null);
});
