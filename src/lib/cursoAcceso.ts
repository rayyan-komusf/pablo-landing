// Sesión de Pablo en usapablo.com para el curso de suscriptores.
//
// El visitante inicia sesión con su cuenta de la app en la API de Pablo
// (POST /v1/auth/login) y `GET /v1/courses/{slug}/access` dice si es Premium
// y cuánto avanzó; el avance se reporta con `PUT /v1/courses/{slug}/progress`.
// Los tokens viven en localStorage de este dominio (usapablo.com y la app no
// comparten almacenamiento); el refresh rota y se renueva una sola vez a la vez.

import { ApiError, crearSesion, esApiError, iniciarSesion, MENSAJE_RED } from "./pabloApi.ts";

const SESION_KEY = "pablo_curso_sesion";
const sesion = crearSesion(SESION_KEY, "local");

export interface ProgresoSesion {
  sesion: string;
  segundos_vistos: number;
  completado: boolean;
  completado_at: string | null;
}

export interface CursoAcceso {
  acceso: boolean;
  plan: string | null;
  nombre: string | null;
  progreso: ProgresoSesion[];
  curso_completado: boolean;
}

export const haySesionCurso = (): boolean => sesion.leer() !== null;

export const emailSesionCurso = (): string | null => sesion.leer()?.email ?? null;

export function cerrarSesionCurso() {
  sesion.borrar();
}

export async function loginCurso(
  email: string,
  password: string,
): Promise<{ ok: boolean; error?: string }> {
  try {
    const s = await iniciarSesion(email.trim().toLowerCase(), password, sesion);
    // Unificar identidad con la app: en PostHog el usuario es su user id.
    try {
      if (s.user_id) (globalThis as any).posthog?.identify?.(s.user_id, { email });
    } catch {
      /* PostHog puede no estar cargado */
    }
    return { ok: true };
  } catch (e) {
    if (esApiError(e, "INVALID_CREDENTIALS")) {
      return { ok: false, error: "Correo o contraseña incorrectos. Es la misma cuenta con la que entras a la app de Pablo." };
    }
    if (esApiError(e, "EMAIL_NOT_VERIFIED")) {
      return {
        ok: false,
        error: "Primero confirma tu correo: entra a la app de Pablo con esta cuenta y escribe el código que te enviamos.",
      };
    }
    if (esApiError(e, "ACCOUNT_DISABLED")) {
      return { ok: false, error: "Tu cuenta está desactivada. Escríbenos por WhatsApp y te ayudamos." };
    }
    if (e instanceof ApiError && e.status > 0) return { ok: false, error: e.message };
    return { ok: false, error: MENSAJE_RED };
  }
}

const aProgreso = (filas: any): ProgresoSesion[] =>
  Array.isArray(filas)
    ? filas.map((p: any) => ({
        sesion: String(p?.session ?? ""),
        segundos_vistos: Number(p?.seconds_watched) || 0,
        completado: p?.completed === true,
        completado_at: typeof p?.completed_at === "string" ? p.completed_at : null,
      }))
    : [];

/** null = sin sesión o error de red; con sesión devuelve acceso + progreso. */
export async function verificarAccesoCurso(curso: string): Promise<CursoAcceso | null> {
  if (!sesion.leer()) return null;
  try {
    const data = await sesion.llamar<any>(`/v1/courses/${encodeURIComponent(curso)}/access`);
    return {
      acceso: data?.access === true,
      plan: null,
      nombre: typeof data?.name === "string" && data.name ? data.name : null,
      progreso: aProgreso(data?.progress),
      curso_completado: data?.course_completed === true,
    };
  } catch (e) {
    // Token rechazado (no un corte de red ni un 5xx): la sesión ya no sirve.
    if (e instanceof ApiError && e.status === 401 && e.code !== "UNAUTHENTICATED") cerrarSesionCurso();
    return null;
  }
}

export async function reportarProgresoCurso(
  curso: string,
  sesionCurso: string,
  segundosVistos: number,
  completado: boolean,
): Promise<{ sesion_completada: boolean; curso_completado: boolean } | null> {
  if (!sesion.leer()) return null;
  try {
    const data = await sesion.llamar<any>(`/v1/courses/${encodeURIComponent(curso)}/progress`, {
      method: "PUT",
      body: { session: sesionCurso, seconds_watched: Math.floor(segundosVistos), completed: completado },
      // keepalive: los reportes de progreso al cerrar la pestaña sí llegan.
      keepalive: true,
    });
    return {
      sesion_completada: data?.session_completed === true,
      curso_completado: data?.course_completed === true,
    };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401 && e.code !== "UNAUTHENTICATED") cerrarSesionCurso();
    return null;
  }
}
