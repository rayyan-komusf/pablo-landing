/**
 * Cliente de la API de Pablo (Go) para la landing. Reemplaza las llamadas a
 * Supabase (auth/v1, rest/v1 y las edge functions): no hay claves en el código.
 *
 * - URL base: `PUBLIC_PABLO_API_URL` (build de Astro). Sin valor = producción.
 * - Errores: `{"error":{"code","message","details"}}`; se decide SIEMPRE por
 *   `code` (estable) y `message` es el texto para mostrar.
 * - Sesión: access token corto + refresh token que ROTA en cada /refresh. Una
 *   sola renovación a la vez (reusar un refresh ya rotado revoca la sesión).
 * - Pase a la app: nunca se mandan tokens en la URL. Con sesión se pide un
 *   ticket (`POST /v1/auth/handoff`, 2 min, un uso) y se va a
 *   `<app>/auth/sesion#ticket=…&next=…`; la app lo canjea.
 *
 * Contrato: pablo-api/docs/openapi.yaml · guía: pablo-api/docs/guia-clientes.md.
 * Se usa desde módulos (import) y, para los scripts inline del onboarding,
 * como `window.pabloApi` (lo publica components/PabloApi.astro).
 */

export const API_POR_DEFECTO = "https://api.usapablo.com";
export const APP_POR_DEFECTO = "https://app.usapablo.com";

// En Node (tests) import.meta.env no existe: por eso el `?.`.
const ENV: Record<string, string | undefined> = (import.meta as any).env ?? {};

export function apiBase(): string {
  const url = String(ENV.PUBLIC_PABLO_API_URL ?? "").trim();
  return (url || API_POR_DEFECTO).replace(/\/+$/, "");
}

const esLocal = () =>
  typeof location !== "undefined" && /^(localhost|127\.0\.0\.1|192\.168\.)/.test(location.hostname);

/** URL de la web app (`PUBLIC_PABLO_APP_URL`; sin valor, app.usapablo.com). */
export function appUrl(): string {
  const url = String(ENV.PUBLIC_PABLO_APP_URL ?? "").trim();
  return (url || APP_POR_DEFECTO).replace(/\/+$/, "");
}

/** Base de la web app para el onboarding: en local (localhost/LAN) la app
 *  local, para testear el registro de punta a punta; si no, appUrl(). */
export function appBase(): string {
  return esLocal() ? "http://localhost:8080" : appUrl();
}

/** Origen de la app configurada (para decorar solo enlaces hacia ella). */
export function appOrigin(): string {
  try {
    return new URL(appUrl()).origin;
  } catch {
    return APP_POR_DEFECTO;
  }
}

/* ------------------------------------------------------------------ */
/* HTTP y errores                                                      */
/* ------------------------------------------------------------------ */

export class ApiError extends Error {
  status: number;
  code: string;
  details: Record<string, unknown>;
  constructor(status: number, code: string, message: string, details: Record<string, unknown> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export const esApiError = (e: unknown, code?: string): e is ApiError =>
  e instanceof ApiError && (code === undefined || e.code === code);

export const MENSAJE_RED = "No pudimos conectar con el servidor. Revisa tu internet e intenta de nuevo.";

export interface Opciones {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  /** JSON, o FormData tal cual (multipart). */
  body?: unknown;
  token?: string | null;
  idempotencyKey?: string;
  keepalive?: boolean;
  signal?: AbortSignal;
}

/** Llamada a la API. Devuelve el JSON (undefined en 204) o lanza ApiError. */
export async function api<T = any>(path: string, o: Opciones = {}): Promise<T> {
  const headers: Record<string, string> = {};
  let body: BodyInit | undefined;
  if (typeof FormData !== "undefined" && o.body instanceof FormData) {
    body = o.body;
  } else if (o.body !== undefined) {
    headers["Content-Type"] = "application/json";
    body = JSON.stringify(o.body);
  }
  if (o.token) headers.Authorization = "Bearer " + o.token;
  if (o.idempotencyKey) headers["Idempotency-Key"] = o.idempotencyKey;
  const init: RequestInit = { method: o.method ?? (body ? "POST" : "GET"), headers, body };
  if (o.keepalive) init.keepalive = true;
  if (o.signal) init.signal = o.signal;
  let res: Response;
  try {
    res = await globalThis.fetch(apiBase() + path, init);
  } catch (e) {
    if (e instanceof Error && (e.name === "TimeoutError" || e.name === "AbortError")) {
      throw new ApiError(0, "TIMEOUT", "El servidor tardó demasiado. Intenta de nuevo.");
    }
    throw new ApiError(0, "NETWORK", MENSAJE_RED);
  }
  if (res.status === 204) return undefined as T;
  let data: any = null;
  try {
    data = await res.json();
  } catch {
    /* cuerpo vacío o no JSON */
  }
  if (!res.ok) {
    const err = data?.error ?? {};
    throw new ApiError(
      res.status,
      typeof err.code === "string" ? err.code : "HTTP_" + res.status,
      typeof err.message === "string" && err.message ? err.message : "Algo salió mal. Intenta de nuevo.",
      err.details && typeof err.details === "object" ? err.details : {},
    );
  }
  return data as T;
}

export const nuevaLlave = (prefijo = "landing"): string =>
  prefijo + "-" + (typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Date.now().toString(36) + Math.random().toString(36).slice(2, 12));

/* ------------------------------------------------------------------ */
/* Sesión                                                              */
/* ------------------------------------------------------------------ */

export interface Sesion {
  access_token: string;
  refresh_token: string;
  access_expires_at?: string;
  refresh_expires_at?: string;
  user_id?: string;
  /** Solo para prellenar formularios; no viene de la API. */
  email?: string;
}

const esSesion = (s: any): s is Sesion =>
  Boolean(s && typeof s.access_token === "string" && s.access_token && typeof s.refresh_token === "string" && s.refresh_token);

/** Instante (ms) en que vence el access token; null si no se sabe. */
function venceAccess(s: Sesion): number | null {
  const t = s.access_expires_at ? Date.parse(s.access_expires_at) : NaN;
  if (Number.isFinite(t)) return t;
  try {
    const p = JSON.parse(atob(s.access_token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
    return typeof p.exp === "number" ? p.exp * 1000 : null;
  } catch {
    return null;
  }
}

export interface AlmacenSesion {
  leer(): Sesion | null;
  guardar(s: Sesion): void;
  borrar(): void;
  /** Access token vigente (renueva si vence en menos de 1 min). null = sin sesión. */
  accessToken(forzarRenovacion?: boolean): Promise<string | null>;
  /** Llamada con sesión; ante 401 TOKEN_EXPIRED renueva una vez y reintenta. */
  llamar<T = any>(path: string, o?: Opciones): Promise<T>;
}

/**
 * Sesión guardada en `sessionStorage` (onboarding: dura la pestaña) o en
 * `localStorage` (curso: persiste). Sin storage (modo privado) vive en memoria.
 */
export function crearSesion(clave: string, tipo: "session" | "local"): AlmacenSesion {
  let memoria: Sesion | null = null;
  let renovando: Promise<string | null> | null = null;
  const storage = (): Storage => (tipo === "local" ? globalThis.localStorage : globalThis.sessionStorage);

  const almacen: AlmacenSesion = {
    leer() {
      try {
        const s = JSON.parse(storage().getItem(clave) ?? "null");
        memoria = esSesion(s) ? s : null;
      } catch {
        /* sin storage: lo de memoria */
      }
      return memoria;
    },
    guardar(s) {
      memoria = { ...s };
      try {
        storage().setItem(clave, JSON.stringify(memoria));
      } catch {
        /* modo privado: dura lo que dure la página */
      }
    },
    borrar() {
      memoria = null;
      try {
        storage().removeItem(clave);
      } catch {
        /* nada */
      }
    },
    async accessToken(forzarRenovacion = false) {
      const s = almacen.leer();
      if (!s) return null;
      const vence = venceAccess(s);
      // Vencimiento desconocido: se asume vigente y que la API responda.
      if (!forzarRenovacion && (vence === null || vence - 60_000 > Date.now())) return s.access_token;
      if (!renovando) {
        renovando = (async () => {
          try {
            const nueva = await api<Sesion>("/v1/auth/refresh", { method: "POST", body: { refresh_token: s.refresh_token } });
            // No pisar un login más nuevo ni revivir una sesión cerrada.
            const actual = almacen.leer();
            if (actual?.refresh_token !== s.refresh_token) return actual?.access_token ?? null;
            almacen.guardar({ ...nueva, email: s.email });
            return nueva.access_token;
          } catch (e) {
            // Refresh rechazado = la sesión murió; un corte de red o un 5xx no la borra.
            if (e instanceof ApiError && (e.status === 400 || e.status === 401)) {
              if (almacen.leer()?.refresh_token === s.refresh_token) almacen.borrar();
            }
            return null;
          }
        })().finally(() => {
          renovando = null;
        });
      }
      return renovando;
    },
    async llamar<T = any>(path: string, o: Opciones = {}) {
      const token = await almacen.accessToken();
      if (!token) throw new ApiError(401, "UNAUTHENTICATED", "Inicia sesión para seguir.");
      try {
        return await api<T>(path, { ...o, token });
      } catch (e) {
        if (!esApiError(e, "TOKEN_EXPIRED")) throw e;
        const nuevo = await almacen.accessToken(true);
        if (!nuevo) throw e;
        return api<T>(path, { ...o, token: nuevo });
      }
    },
  };
  return almacen;
}

/** Sesión del onboarding y de los botones de planes (misma pestaña). */
export const CLAVE_SESION_ONBOARDING = "pablo_sesion_tokens";
export const sesionOnboarding = crearSesion(CLAVE_SESION_ONBOARDING, "session");

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export interface RespuestaRegistro {
  user_id: string;
  verification_required: boolean;
  code_sent: boolean;
}

/** Crea la cuenta SIN sesión: manda un código de 6 dígitos al correo. */
export function registrar(p: {
  email: string;
  password: string;
  first_name: string;
  source?: "onboarding" | "landing";
  attribution?: Record<string, string>;
}): Promise<RespuestaRegistro> {
  return api<RespuestaRegistro>("/v1/auth/signup", { method: "POST", body: p });
}

export async function verificarCorreo(email: string, code: string, almacen = sesionOnboarding): Promise<Sesion> {
  const s = await api<Sesion>("/v1/auth/email/verify", { method: "POST", body: { email, code } });
  almacen.guardar({ ...s, email });
  return s;
}

export function reenviarCodigo(email: string): Promise<void> {
  return api<void>("/v1/auth/email/resend", { method: "POST", body: { email } });
}

export async function iniciarSesion(email: string, password: string, almacen = sesionOnboarding): Promise<Sesion> {
  const s = await api<Sesion>("/v1/auth/login", { method: "POST", body: { email, password } });
  almacen.guardar({ ...s, email });
  return s;
}

/** Guarda el apellido en el perfil (el signup no lo acepta). Nunca bloquea. */
export async function guardarApellido(apellido: string, almacen = sesionOnboarding): Promise<void> {
  const last = apellido.trim().slice(0, 80);
  if (!last) return;
  try {
    await almacen.llamar("/v1/me", { method: "PATCH", body: { last_name: last } });
  } catch {
    /* el apellido se puede poner después en el perfil */
  }
}

let proveedoresCache: Promise<{ googleWeb: boolean }> | null = null;
/** Formas de entrar activas (GET /v1/auth/providers). Ante un error, Google apagado. */
export function proveedores(): Promise<{ googleWeb: boolean }> {
  if (!proveedoresCache) {
    proveedoresCache = api<any>("/v1/auth/providers")
      .then((p) => ({ googleWeb: p?.google?.web === true }))
      .catch(() => ({ googleWeb: false }));
  }
  return proveedoresCache;
}

/* ------------------------------------------------------------------ */
/* Google (web, redirect con PKCE)                                     */
/* ------------------------------------------------------------------ */

const CLAVE_VERIFICADOR = "pablo_google_verifier";

function base64url(bytes: Uint8Array): string {
  let s = "";
  bytes.forEach((b) => (s += String.fromCharCode(b)));
  return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Paso 1: genera el verificador (queda en sessionStorage), manda su S256 y
 * devuelve la URL de Google. Google vuelve a la API, que redirige a
 * `return_url#ticket=…` (página /auth/google de la landing).
 */
export async function empezarGoogle(p: {
  returnUrl: string;
  source?: "onboarding" | "landing";
  attribution?: Record<string, string>;
}): Promise<string> {
  const verifier = base64url(crypto.getRandomValues(new Uint8Array(32)));
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(verifier));
  sessionStorage.setItem(CLAVE_VERIFICADOR, verifier);
  const r = await api<{ auth_url: string }>("/v1/auth/google/start", {
    method: "POST",
    body: {
      return_url: p.returnUrl,
      code_challenge: base64url(new Uint8Array(digest)),
      ...(p.source ? { source: p.source } : {}),
      ...(p.attribution ? { attribution: p.attribution } : {}),
    },
  });
  return r.auth_url;
}

/** Paso 3: canjea el ticket con el verificador guardado (un solo uso). */
export async function canjearGoogle(ticket: string, almacen = sesionOnboarding): Promise<Sesion & { new_user: boolean }> {
  let verifier = "";
  try {
    verifier = sessionStorage.getItem(CLAVE_VERIFICADOR) ?? "";
    sessionStorage.removeItem(CLAVE_VERIFICADOR);
  } catch {
    /* sin storage no hay verificador: el canje falla con INVALID_TICKET */
  }
  const s = await api<Sesion & { new_user: boolean }>("/v1/auth/google/exchange", {
    method: "POST",
    body: { ticket, code_verifier: verifier },
  });
  almacen.guardar(s);
  return s;
}

/* ------------------------------------------------------------------ */
/* Pase de sesión a la app                                             */
/* ------------------------------------------------------------------ */

const PLANES = ["semanal", "mensual", "anual"];

/** Ruta de la app tras el pase: el checkout del plan, o el dashboard. */
export function nextPago(plan: string | null, codigo?: string | null, lista = false): string {
  if (!plan || !PLANES.includes(plan)) return "/dashboard";
  let ruta = "/pricing?plan=" + plan + "&continuar=1";
  if (codigo) ruta += "&codigo=" + encodeURIComponent(codigo);
  if (lista) ruta += "&precio=lista";
  return ruta;
}

/** `next` según la query de un enlace a /auth/sesion (plan, codigo, precio, destino). */
export function nextDesdeUrl(url: string): string {
  try {
    const q = new URL(url).searchParams;
    if (q.get("destino") === "importar-plantilla") return "/importar-plantilla";
    return nextPago(q.get("plan"), q.get("codigo"), q.get("precio") === "lista");
  } catch {
    return "/dashboard";
  }
}

/** Pone el ticket (y la ruta destino) en el FRAGMENT: nunca viaja al servidor. */
export function conPase(url: string, ticket: string, next?: string | null): string {
  const u = new URL(url);
  const h = new URLSearchParams({ ticket });
  if (next) h.set("next", next);
  u.hash = h.toString();
  return u.toString();
}

/** Ticket del pase (`POST /v1/auth/handoff`); null sin sesión o si falla. */
export async function pedirPase(almacen = sesionOnboarding): Promise<string | null> {
  if (!almacen.leer()) return null;
  try {
    const r = await almacen.llamar<{ ticket: string }>("/v1/auth/handoff", { method: "POST" });
    return typeof r?.ticket === "string" && r.ticket ? r.ticket : null;
  } catch {
    return null;
  }
}

/**
 * URL de `<app>/auth/sesion?…` lista para entrar con sesión: le agrega
 * `#ticket=…&next=…`. null si no hay sesión o no se pudo emitir el ticket
 * (entonces el que llama usa el flujo sin sesión: login en la app).
 */
export async function irConPase(urlSesion: string, next?: string | null, almacen = sesionOnboarding): Promise<string | null> {
  const ticket = await pedirPase(almacen);
  if (!ticket) return null;
  return conPase(urlSesion, ticket, next === undefined ? nextDesdeUrl(urlSesion) : next);
}

/* ------------------------------------------------------------------ */
/* Atribución del registro                                             */
/* ------------------------------------------------------------------ */

/** Únicas claves que guarda la API (las demás se ignoran). */
const CLAVES_ATRIBUCION: Record<string, number> = {
  utm_source: 150, utm_medium: 150, utm_campaign: 150, utm_content: 150, utm_term: 150,
  ref: 150, landing: 150, fbc: 500, fbp: 500, ttclid: 500, ttp: 500, source_url: 500, ab: 150,
};

/** Solo las claves de la whitelist, como texto y recortadas. */
export function limpiarAtribucion(datos: Record<string, unknown>): Record<string, string> | undefined {
  const out: Record<string, string> = {};
  for (const [k, max] of Object.entries(CLAVES_ATRIBUCION)) {
    const v = datos[k];
    if (typeof v === "string" && v.trim()) out[k] = v.trim().slice(0, max);
  }
  return Object.keys(out).length ? out : undefined;
}

/**
 * Primer toque (`pablo_atrib_v1`, ver Atribucion.astro) + clic de Meta/TikTok
 * (fbc/fbp/ttclid/ttp) + variante A/B + página. Con esto Go manda el
 * CompleteRegistration por CAPI con el mismo event_id que el pixel
 * (`registro_<user_id>`); reemplaza la función meta-registro.
 */
export function atribucionRegistro(): Record<string, string> | undefined {
  const w: any = typeof window !== "undefined" ? window : {};
  let datos: Record<string, unknown> = {};
  try {
    datos = { ...(JSON.parse(localStorage.getItem("pablo_atrib_v1") || "null") || {}) };
  } catch {
    /* sin primer toque */
  }
  try {
    const fb = w.pabloFbCookies?.() ?? {};
    if (fb.fbc) datos.fbc = fb.fbc;
    if (fb.fbp) datos.fbp = fb.fbp;
  } catch {
    /* pixel ausente */
  }
  try {
    const tt = w.pabloTtClic?.() ?? {};
    if (tt.ttclid) datos.ttclid = tt.ttclid;
    if (tt.ttp) datos.ttp = tt.ttp;
  } catch {
    /* pixel ausente */
  }
  try {
    const ab = w.pabloAB?.abDelRegistro?.();
    if (typeof ab === "string" && /^[a-z0-9_-]+:[a-z0-9_-]+$/i.test(ab)) datos.ab = ab;
  } catch {
    /* sin experimento */
  }
  if (typeof location !== "undefined") datos.source_url = location.origin + location.pathname;
  return limpiarAtribucion(datos);
}

/** Escapa texto para meterlo en innerHTML (respuestas del modelo, nombres). */
export function escaparHtml(s: unknown): string {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
