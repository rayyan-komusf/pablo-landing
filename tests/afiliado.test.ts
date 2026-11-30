import { test } from "node:test";
import assert from "node:assert/strict";
import { afiliadoVigente, capturarAfiliado, conAfiliado, CLAVE_AFILIADO, nombreAfiliado } from "../src/lib/afiliado.ts";
import { destinoPagoPablo } from "../src/lib/checkoutApp.ts";

function conStorage(run: (store: Map<string, string>) => void) {
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  } });
  try { run(store); } finally { Reflect.deleteProperty(globalThis, "localStorage"); }
}

test("?a= válido se guarda; el último link gana y el inválido no lo pisa", () => conStorage(() => {
  capturarAfiliado("?a=juan");
  capturarAfiliado("?utm_source=ig&a=maria.p_23");
  for (const malo of ["?a=x", `?a=${"x".repeat(41)}`, "?a=%3Cscript%3E", "?a=a%20b", "?a="]) capturarAfiliado(malo);
  assert.equal(afiliadoVigente(), "maria.p_23");
}));

test("el afiliado vence a los 30 días", () => conStorage((store) => {
  store.set(CLAVE_AFILIADO, JSON.stringify({ codigo: "maria", ts: Date.now() - 31 * 86400000 }));
  assert.equal(afiliadoVigente(), null);
  assert.equal(store.has(CLAVE_AFILIADO), false);
  store.set(CLAVE_AFILIADO, JSON.stringify({ codigo: "maria", ts: Date.now() - 29 * 86400000 }));
  assert.equal(afiliadoVigente(), "maria");
}));

test("sin storage (Safari privado) nada se rompe", () => {
  capturarAfiliado("?a=maria");
  assert.equal(afiliadoVigente(), null);
  assert.equal(conAfiliado("https://app.usapablo.com/pricing"), "https://app.usapablo.com/pricing");
});

test("conAfiliado solo decora app.usapablo.com y conserva query y fragmento", () => conStorage(() => {
  capturarAfiliado("?a=maria");
  const url = new URL(conAfiliado("https://app.usapablo.com/auth/sesion?plan=anual#ticket=t"));
  assert.equal(url.searchParams.get("a"), "maria");
  assert.equal(url.searchParams.get("plan"), "anual");
  assert.equal(url.hash, "#ticket=t");
  for (const ajena of ["https://whop.com/checkout/x", "http://app.usapablo.com/", "/planes", "https://app.usapablo.com.evil.test/"]) {
    assert.equal(conAfiliado(ajena), ajena);
  }
}));

test("destinoPagoPablo lleva a desde la URL actual o desde lo guardado", () => {
  assert.equal(new URL(destinoPagoPablo("anual", "?a=maria")).searchParams.get("a"), "maria");
  assert.equal(new URL(destinoPagoPablo("anual", "?a=%3Cx%3E")).searchParams.get("a"), null);
  assert.equal(new URL(destinoPagoPablo("anual", "")).searchParams.get("a"), null);
  conStorage(() => {
    capturarAfiliado("?a=juan");
    assert.equal(new URL(destinoPagoPablo("anual", "")).searchParams.get("a"), "juan");
    const conSesion = new URL(destinoPagoPablo("mensual", "?a=maria", "", "ticket-1"));
    assert.equal(conSesion.pathname, "/auth/sesion");
    assert.equal(conSesion.searchParams.get("a"), "maria");
  });
});

test("nombreAfiliado: nombre del autorizado, null si no está, y una sola consulta por pestaña", async () => {
  const session = new Map<string, string>();
  Object.defineProperty(globalThis, "sessionStorage", { configurable: true, value: {
    getItem: (k: string) => session.get(k) ?? null,
    setItem: (k: string, v: string) => session.set(k, v),
  } });
  try {
    const llamadas: string[] = [];
    const fetcher = (async (url: string) => {
      const codigo = decodeURIComponent(String(url).split("/v1/public/affiliates/")[1]);
      llamadas.push(codigo);
      return codigo === "maria.p_23"
        ? Response.json({ name: "María" })
        : Response.json({ error: { code: "AFFILIATE_NOT_FOUND", message: "No existe." } }, { status: 404 });
    }) as unknown as typeof fetch;
    assert.equal(await nombreAfiliado("maria.p_23", fetcher), "María");
    assert.equal(await nombreAfiliado("maria.p_23", fetcher), "María");
    assert.equal(await nombreAfiliado("intruso", fetcher), null);
    assert.equal(await nombreAfiliado("intruso", fetcher), null);
    assert.deepEqual(llamadas, ["maria.p_23", "intruso"]);
    const caido = (async () => new Response("", { status: 500 })) as unknown as typeof fetch;
    assert.equal(await nombreAfiliado("otro", caido), null);
  } finally {
    Reflect.deleteProperty(globalThis, "sessionStorage");
  }
});
