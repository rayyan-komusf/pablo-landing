// ============================================================
//  SITE MODE — cambia aquí para alternar entre modos
//  'waitlist' → botones abren el modal de lista de espera
//  'live'     → botones llevan a la sección #planes
// ============================================================
export const SITE_MODE: 'waitlist' | 'live' = 'live';

// ============================================================
//  OFFER MODE — controla si la oferta de los planes está activa
//  true  → botones de los planes funcionan con normalidad
//  false → botones se reemplazan por "Oferta no disponible"
// ============================================================
export const OFFER_AVAILABLE = true;

// ============================================================
//  Los planes WHOP empiezan con cobro inmediato al confirmar.
// ============================================================
export const FREE_TRIAL = false;

// ============================================================
//  OFERTA MILLONARIA (webinar 23-jul-2026) — ventana 23 al 29 de julio,
//  hora Perú. La landing la evalúa EN EL CLIENTE (scripts inline con estas
//  fechas): countdown, trials de 14 días y bonos del plan anual aparecen
//  solos el 23 y desaparecen solos el 30, sin redeploy. Mantener en sync
//  con la edge function `stripe-suscripcion` y `src/lib/promoMillonaria.ts`
//  de la app, que usan la misma ventana.
// ============================================================
// ============================================================
//  BLACK FRIDAY 2026 (oferta del sol) — banner con cuenta regresiva en todas
//  las páginas (BannerBlackFriday.astro, pedido de Rodrigo del 27-nov). Se
//  evalúa EN EL CLIENTE: aparece y desaparece solo. Mantener igual que
//  `app_config.oferta_sol` (desde/hasta) de la app: 27-nov 00:00 al 30-nov
//  23:59, hora Perú.
// ============================================================
export const PROMO_BLACK_FRIDAY = {
  inicioISO: '2026-11-27T00:00:00-05:00',
  // Rodrigo (27-nov): la cuenta regresiva anuncia que termina el 29 a
  // medianoche y ese día se «extiende» un día más. El reloj cuenta hasta
  // cuentaHastaISO y, al llegar, pasa solo a finISO (sin redeploy). finISO es
  // el cierre real y coincide con app_config.oferta_sol.hasta de la app.
  cuentaHastaISO: '2026-11-30T00:00:00-05:00',
  finISO: '2026-12-01T00:00:00-05:00',
  enlace:
    'https://app.usapablo.com/pricing?plan=mensual&promo=sol&continuar=1' +
    '&utm_source=landing&utm_medium=banner&utm_campaign=blackfriday2026&utm_content=banner-superior',
} as const;

export const PROMO_MILLONARIA = {
  // FLASH en el HOME (banner + bonos en Pricing) y bonus 1-a-1: SOLO la noche
  // del webinar — aparece a las 8:40 PM y desaparece a medianoche del 23. El
  // resto del tiempo el home se ve normal (la oferta sigue viva en /webinar).
  nocheInicioISO: '2026-07-23T20:40:00-05:00',
  nocheFinISO: '2026-07-24T00:00:00-05:00',
  // OFERTA activa (checkout: anual sin trial, mensual 14d; página de ventas):
  // del fin del webinar (8:40 PM del 23) al 29 de julio.
  ofertaInicioISO: '2026-07-23T20:40:00-05:00',
  ofertaFinISO: '2026-07-30T00:00:00-05:00',
} as const;

// ============================================================
//  KOMU PROMO MODE — activa el modo evento "Los 4 Pecados de Pablo"
//  true  → muestra el diseño especial de La Komu en la sección de planes
//  false → muestra el diseño normal de precios
// ============================================================
export const KOMU_PROMO = false;

// Configuración de cada modo
export const CTA_CONFIG = {
  waitlist: {
    label: 'Únete a la lista de espera',
    href: null, // null = abre el modal
  },
  live: {
    label: 'Empieza ahora',
    href: '/onboarding',
  },
} as const;

// Acceso directo al modo activo
export const CTA = CTA_CONFIG[SITE_MODE];
export const IS_LIVE = SITE_MODE === 'live';

// ============================================================
//  WEBINAR "LOS 4 MANDAMIENTOS FINANCIEROS"
//  Landing en /eventos/cuatro-mandamientos
// ============================================================
export const WEBINAR_MANDAMIENTOS = {
  nombre: 'Los 4 Mandamientos Financieros',
  fechaTexto: 'Jueves 23 de julio',
  horaTexto: '8:00 PM (hora peruana)',
  horaConfirmada: true, // false → la landing muestra "Hora por confirmar"
  fechaISO: '2026-07-23T20:00:00-05:00', // usada por el contador regresivo
  plataforma: 'YouTube',
  // Grupo de WhatsApp del webinar
  whatsappUrl: 'https://chat.whatsapp.com/BXhFKSLO1QWApbvAnqJPTo?s=cl&p=i&ilr=0',
  // Campaña en la API de Pablo: POST /v1/public/webinars/{slug}/register
  // guarda el contacto y manda la bienvenida (fecha y links viven en la API).
  slug: 'cuatro-mandamientos',
  leadKey: 'pablo_webinar_4mandamientos_lead',
} as const;

// ============================================================
//  APP LINKS
// ============================================================
export const APP_URL = 'https://app.usapablo.com/';

// ============================================================
//  CHECKOUT — WHOP en la app, con sesión y sin prueba gratuita.
// ============================================================
export const CHECKOUT_URLS = {
  weekly: 'https://app.usapablo.com/pricing?plan=semanal',
  monthly: 'https://app.usapablo.com/pricing?plan=mensual',
  annual_trial: 'https://app.usapablo.com/pricing?plan=anual', // Alias histórico, sin trial.
  annual_no_trial: 'https://app.usapablo.com/pricing?plan=anual',
};

// URL de la app en el App Store (la pasó Rodrigo el 19-ago).
export const APP_STORE_URL =
  'https://apps.apple.com/us/app/pablo-tu-compa%C3%B1ero-financiero/id6792320815';

// URL de la app en Google Play (publicada; ficha verificada el 13-oct-2026).
export const PLAY_STORE_URL =
  'https://play.google.com/store/apps/details?id=app.usapablo.android';

// Onboarding v2 · oferta por tiempo limitado: plan de 6 meses a S/100 con 1 mes
// gratis. Ese plan todavía NO existe en la pasarela (Whop/Flow): mientras sea
// false, la tarjeta se ve como «Muy pronto» y no se puede elegir. Encenderlo
// solo cuando la app acepte plan=semestral en /pricing y /auth/sesion.
export const PLAN_SEMESTRAL_ACTIVO = false;
