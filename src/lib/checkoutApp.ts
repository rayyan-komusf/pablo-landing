import { afiliadoVigente, codigoAfiliadoValido } from "./afiliado.ts";
import { conPrecioLista } from "./precioLista.ts";
import { appUrl, conPase, nextPago } from "./pabloApi.ts";

/** Prices and entitlement are verified by the authenticated app, never by this URL. */
/** `pauta` = la visita vino de un anuncio: la app cobra la oferta. Fuera de pauta va precio=lista. */
/**
 * Con `ticket` (pase de sesión de `POST /v1/auth/handoff`) va a `/auth/sesion`
 * con `#ticket=…&next=/pricing?plan=…&continuar=1` en el fragmento; sin ticket,
 * a `/pricing` (la app pide iniciar sesión y retoma el plan).
 */
export function destinoPagoPablo(plan: string, search = "", codigo = "", ticket?: string | null, pauta = true): string {
  const selected = ["semanal", "mensual", "anual"].includes(plan) ? plan : "mensual";
  const conTicket = typeof ticket === "string" && Boolean(ticket);
  const url = new URL(appUrl() + (conTicket ? "/auth/sesion" : "/pricing"));
  url.searchParams.set("plan", selected);
  const source = new URLSearchParams(search);
  for (const key of ["utm_source", "utm_medium", "utm_campaign", "utm_content", "utm_term", "ph_did", "fbclid", "ttclid"]) {
    const value = source.get(key);
    if (value) url.searchParams.set(key, value);
  }
  const enUrl = source.get("a");
  const afiliado = codigoAfiliadoValido(enUrl) ? enUrl : afiliadoVigente();
  if (afiliado) url.searchParams.set("a", afiliado);
  const coupon = codigo || source.get("codigo");
  if (coupon) url.searchParams.set("codigo", coupon);
  const conPrecio = new URL(conPrecioLista(url.toString(), pauta));
  if (!conTicket) return conPrecio.toString();
  return conPase(conPrecio.toString(), ticket!, nextPago(selected, coupon, conPrecio.searchParams.get("precio") === "lista"));
}
