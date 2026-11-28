import { appUrl, CLAVE_SESION_ONBOARDING, irConPase } from "./pabloApi.ts";

export const FLOW_SESION_KEY = CLAVE_SESION_ONBOARDING;
export type ConfirmacionFlow = {
  ok?: boolean; error?: string; en_trial?: boolean; periodo_gratis?: boolean;
  pago_pendiente?: boolean; cobro_pendiente?: boolean; acceso_bloqueado?: boolean;
};

/** Los enlaces históricos ya no confirman pagos ni contactan al proveedor retirado. */
export async function confirmarRetornoFlow(_token: string): Promise<ConfirmacionFlow> {
  throw new Error("Este enlace pertenece al sistema anterior. Revisa tu suscripción en Facturación de Pablo.");
}

export function mensajeConfirmacionFlow(_res: ConfirmacionFlow): { titulo: string; detalle: string } {
  return { titulo: "Revisa tu suscripción", detalle: "Consulta el estado verificado de tu cuenta en Facturación de Pablo." };
}

/**
 * Puente a la app: con la sesión de esta pestaña pide un pase
 * (`POST /v1/auth/handoff`) y va a `/auth/sesion#ticket=…` (el ticket viaja en
 * el fragmento, nunca en una petición). Sin sesión o si el pase falla, al login.
 */
export async function urlAppTrasFlow(): Promise<string> {
  const conPase = await irConPase(appUrl() + "/auth/sesion", null);
  return conPase ?? appUrl() + "/auth";
}
