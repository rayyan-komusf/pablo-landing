import { test } from "node:test";
import assert from "node:assert/strict";
import { cerrarSesionCurso, haySesionCurso, loginCurso, reportarProgresoCurso, verificarAccesoCurso } from "../src/lib/cursoAcceso.ts";

const key = "pablo_curso_sesion";
const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status });
const apiError = (code: string, status: number) => json({ error: { code, message: code } }, status);
const expired = { access_token: "old", refresh_token: "refresh", access_expires_at: "2020-01-01T00:00:00Z" };
const enUnaHora = () => new Date(Date.now() + 3600_000).toISOString();
const acceso = { access: true, name: "Ana", sessions: ["s1"], progress: [{ session: "s1", seconds_watched: 30, completed: true, completed_at: null }], course_completed: false };

async function fixture(run: (store: Map<string, string>) => Promise<void>) {
  const savedFetch = globalThis.fetch;
  const savedStorage = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
  const store = new Map<string, string>();
  Object.defineProperty(globalThis, "localStorage", { configurable: true, value: {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => store.set(k, v),
    removeItem: (k: string) => store.delete(k),
  } });
  try { await run(store); }
  finally {
    cerrarSesionCurso();
    globalThis.fetch = savedFetch;
    if (savedStorage) Object.defineProperty(globalThis, "localStorage", savedStorage);
    else Reflect.deleteProperty(globalThis, "localStorage");
  }
}

test("un corte de red al renovar devuelve null y conserva la sesión para reintentar", () => fixture(async (store) => {
  store.set(key, JSON.stringify(expired));
  globalThis.fetch = async () => { throw new Error("offline"); };
  assert.equal(await verificarAccesoCurso("curso"), null);
  assert.equal(haySesionCurso(), true);
}));

test("dos consultas simultáneas comparten una sola renovación", () => fixture(async (store) => {
  store.set(key, JSON.stringify(expired));
  let renewals = 0;
  globalThis.fetch = (async (url: string) => {
    if (String(url).endsWith("/v1/auth/refresh")) {
      renewals++;
      return json({ access_token: "new", refresh_token: "rotated", access_expires_at: enUnaHora(), user_id: "u1" });
    }
    return json(acceso);
  }) as unknown as typeof fetch;
  const results = await Promise.all([verificarAccesoCurso("curso"), verificarAccesoCurso("curso")]);
  assert.equal(renewals, 1);
  assert(results.every((r) => r?.acceso));
  assert.equal(JSON.parse(store.get(key)!).refresh_token, "rotated");
}));

test("fallo temporal del servidor no borra credenciales", () => fixture(async (store) => {
  store.set(key, JSON.stringify(expired));
  globalThis.fetch = async () => apiError("INTERNAL", 503);
  assert.equal(await verificarAccesoCurso("curso"), null);
  assert.equal(haySesionCurso(), true);
}));

test("token revocado sí cierra la sesión", () => fixture(async (store) => {
  store.set(key, JSON.stringify(expired));
  globalThis.fetch = async () => apiError("INVALID_REFRESH_TOKEN", 401);
  assert.equal(await verificarAccesoCurso("curso"), null);
  assert.equal(haySesionCurso(), false);
}));

test("access vencido en el servidor: renueva una vez y reintenta", () => fixture(async (store) => {
  store.set(key, JSON.stringify({ access_token: "a1", refresh_token: "r1", access_expires_at: enUnaHora() }));
  const vistos: string[] = [];
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    const auth = new Headers(init.headers).get("Authorization");
    vistos.push(String(url).replace(/^.*\/v1/, "/v1") + " " + (auth ?? ""));
    if (String(url).endsWith("/v1/auth/refresh")) return json({ access_token: "a2", refresh_token: "r2", access_expires_at: enUnaHora() });
    return auth === "Bearer a1" ? apiError("TOKEN_EXPIRED", 401) : json(acceso);
  }) as unknown as typeof fetch;
  const r = await verificarAccesoCurso("camino-al-millon");
  assert.equal(r?.acceso, true);
  assert.equal(r?.progreso[0].sesion, "s1");
  assert.equal(r?.progreso[0].completado, true);
  assert.deepEqual(vistos, [
    "/v1/courses/camino-al-millon/access Bearer a1",
    "/v1/auth/refresh ",
    "/v1/courses/camino-al-millon/access Bearer a2",
  ]);
}));

test("sin localStorage el login dura en memoria durante la página", () => fixture(async () => {
  Object.defineProperty(globalThis, "localStorage", { configurable: true, get() { throw new Error("storage blocked"); } });
  globalThis.fetch = (async (url: string) => String(url).endsWith("/v1/auth/login")
    ? json({ access_token: "memory", refresh_token: "memory-refresh", access_expires_at: enUnaHora(), user_id: "u1" })
    : json(acceso)) as unknown as typeof fetch;
  assert.equal((await loginCurso("test@example.invalid", "fake-test-password")).ok, true);
  assert.equal(haySesionCurso(), true);
  assert.equal((await verificarAccesoCurso("curso"))?.acceso, true);
}));

test("login: credenciales malas y correo sin verificar dan mensajes claros", () => fixture(async () => {
  globalThis.fetch = async () => apiError("INVALID_CREDENTIALS", 401);
  assert.match((await loginCurso("a@b.co", "x")).error ?? "", /incorrectos/);
  globalThis.fetch = async () => apiError("EMAIL_NOT_VERIFIED", 403);
  assert.match((await loginCurso("a@b.co", "x")).error ?? "", /confirma tu correo/);
  assert.equal(haySesionCurso(), false);
}));

test("el avance se reporta con PUT y campos en inglés", () => fixture(async (store) => {
  store.set(key, JSON.stringify({ access_token: "a1", refresh_token: "r1", access_expires_at: enUnaHora() }));
  let cuerpo: any = null;
  let metodo = "";
  globalThis.fetch = (async (_url: string, init: RequestInit) => {
    metodo = String(init.method);
    cuerpo = JSON.parse(String(init.body));
    return json({ session_completed: true, course_completed: false, progress: [] });
  }) as unknown as typeof fetch;
  const r = await reportarProgresoCurso("curso", "s1", 61.7, true);
  assert.equal(metodo, "PUT");
  assert.deepEqual(cuerpo, { session: "s1", seconds_watched: 61, completed: true });
  assert.deepEqual(r, { sesion_completada: true, curso_completado: false });
}));
