/**
 * Link de afiliado de Whop: `usapablo.com/?a=<codigo>` (el mismo `a` de los
 * links de Whop). Se guarda aquí y viaja como `?a=` en cada salto a
 * app.usapablo.com, que lo manda al checkout de Whop como `affiliate_code`.
 * Último link gana; vence a los 30 días.
 */
import { apiBase, appOrigin } from "./pabloApi.ts";

export const CLAVE_AFILIADO = "pablo_afiliado";
const VIGENCIA_MS = 30 * 24 * 60 * 60 * 1000;

export const codigoAfiliadoValido = (v: unknown): v is string =>
  typeof v === "string" && /^[A-Za-z0-9_.-]{2,40}$/.test(v);

/** Guarda el `?a=` de la página actual; un código inválido no pisa el vigente. */
export function capturarAfiliado(search = location.search): void {
  try {
    const codigo = new URLSearchParams(search).get("a");
    if (!codigoAfiliadoValido(codigo)) return;
    localStorage.setItem(CLAVE_AFILIADO, JSON.stringify({ codigo, ts: Date.now() }));
  } catch {
    // Safari privado puede negar el storage: se pierde el afiliado, no la venta
  }
}

export function afiliadoVigente(): string | null {
  try {
    const dato = JSON.parse(localStorage.getItem(CLAVE_AFILIADO) ?? "null");
    if (codigoAfiliadoValido(dato?.codigo) && Date.now() - dato.ts < VIGENCIA_MS) return dato.codigo;
    localStorage.removeItem(CLAVE_AFILIADO);
  } catch {
    // sin storage: sin afiliado
  }
  return null;
}

/** Agrega `a` a una URL de app.usapablo.com; cualquier otra URL sale igual. */
export function conAfiliado(url: string): string {
  try {
    const destino = new URL(url);
    const codigo = afiliadoVigente();
    const esApp = (destino.protocol === "https:" && ["app.usapablo.com", "usapablo.app"].includes(destino.hostname)) || destino.origin === appOrigin();
    if (!codigo || !esApp) return url;
    destino.searchParams.set("a", codigo);
    return destino.toString();
  } catch {
    return url;
  }
}

/**
 * Nombre del afiliado para el aviso «Te recomendó …»
 * (`GET /v1/public/affiliates/{code}`: solo afiliados ACTIVOS; cualquier otro
 * código da 404). null si no está autorizado o no hay red: entonces no se
 * muestra nada. Se guarda por pestaña para no consultar en cada página.
 */
export async function nombreAfiliado(codigo: string, fetcher: typeof fetch = (u, i) => globalThis.fetch(u, i)): Promise<string | null> {
  const clave = `pablo_afiliado_nombre_${codigo.toLowerCase()}`;
  const recordar = (valor: string | null) => {
    try {
      sessionStorage.setItem(clave, valor ?? "");
    } catch {
      // noop
    }
  };
  try {
    const previo = sessionStorage.getItem(clave);
    if (previo !== null) return previo || null;
  } catch {
    // sin sessionStorage: se consulta igual
  }
  try {
    const res = await fetcher(`${apiBase()}/v1/public/affiliates/${encodeURIComponent(codigo.toLowerCase())}`, {
      method: "GET",
    });
    // 404 = no está autorizado: se recuerda para no volver a preguntar.
    if (res.status === 404) {
      recordar(null);
      return null;
    }
    if (!res.ok) return null;
    const data = await res.json();
    const nombre = data?.name;
    const valido = typeof nombre === "string" && nombre.trim() ? nombre.trim().slice(0, 60) : null;
    recordar(valido);
    return valido;
  } catch {
    return null;
  }
}
