import { test } from "node:test";
import assert from "node:assert/strict";
import { confirmarRetornoFlow, mensajeConfirmacionFlow, urlAppTrasFlow, FLOW_SESION_KEY } from "../src/lib/flowRetorno.ts";

async function fixture(run: (store: Map<string, string>) => Promise<void>, sesion: unknown = { access_token: "access", refresh_token: "refresh" }) {
  const oldFetch = globalThis.fetch;
  const oldStorage = Object.getOwnPropertyDescriptor(globalThis, "sessionStorage");
  const store = new Map<string, string>();
  if (sesion) store.set(FLOW_SESION_KEY, JSON.stringify(sesion));
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  } });
  try { await run(store); } finally {
    globalThis.fetch = oldFetch;
    if (oldStorage) Object.defineProperty(globalThis, "sessionStorage", oldStorage);
    else Reflect.deleteProperty(globalThis, "sessionStorage");
  }
}
test("retired returns cannot confirm, charge, or contact Flow", () => fixture(async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; throw new Error("unexpected provider request"); };
  await assert.rejects(confirmarRetornoFlow("old-token"), /sistema anterior/);
  await assert.rejects(confirmarRetornoFlow(""), /sistema anterior/);
  assert.equal(calls, 0);
}));
test("historical return flags cannot claim trial or payment success", () => {
  const message = mensajeConfirmacionFlow({ ok: true, en_trial: true, periodo_gratis: true });
  assert.equal(message.titulo, "Revisa tu suscripción");
  assert.doesNotMatch(message.detalle, /gratis|activa|renovará/);
});

test("el puente no inicia otro checkout: pide un pase y lo entrega solo en el fragmento", () => fixture(async () => {
  const llamadas: { url: string; auth: string | null }[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    llamadas.push({ url: String(url), auth: new Headers(init.headers).get("Authorization") });
    return Response.json({ ticket: "pase-1", expires_at: "2026-11-28T00:02:00Z" });
  }) as unknown as typeof fetch;
  const url = new URL(await urlAppTrasFlow());
  assert.equal(url.origin, "https://app.usapablo.com");
  assert.equal(url.pathname, "/auth/sesion");
  assert.equal(url.search, "");
  const hash = new URLSearchParams(url.hash.slice(1));
  assert.equal(hash.get("ticket"), "pase-1");
  assert.equal(hash.get("access_token"), null);
  assert.equal(llamadas.length, 1);
  assert.match(llamadas[0].url, /\/v1\/auth\/handoff$/);
  assert.equal(llamadas[0].auth, "Bearer access");
}));

test("sin sesión o si el pase falla, va al login sin llamar de más", async () => {
  await fixture(async () => {
    let calls = 0;
    globalThis.fetch = (async () => { calls++; return Response.json({}); }) as unknown as typeof fetch;
    assert.equal(await urlAppTrasFlow(), "https://app.usapablo.com/auth");
    assert.equal(calls, 0);
  }, null);
  await fixture(async () => {
    globalThis.fetch = (async () => Response.json({ error: { code: "RATE_LIMITED", message: "x" } }, { status: 429 })) as unknown as typeof fetch;
    assert.equal(await urlAppTrasFlow(), "https://app.usapablo.com/auth");
  });
});
