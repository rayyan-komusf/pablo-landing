/**
 * Motor de navegación del onboarding de Pablo.
 *
 * Reconstruido desde el deployment original y extendido con:
 *  - Pregunta inicial "step-primer" (Quiero que Pablo me ayude a…)
 *  - Barra de progreso proporcional real (antes tenía valores trucados)
 *  - Pregunta 3 (estrés): con nivel <= 2 se salta la animación "No estás solo"
 *  - Visitante recurrente: entra directo a las preguntas (se salta el intro)
 *  - Métricas PostHog por pantalla y por respuesta
 *  - Salida directa (sin modal) desde la primera pantalla
 */

/** Orden lineal de pantallas; las ramificaciones se resuelven en resolveNextStep. */
// Onboarding v2 (Figma «Propuesta v2», nov-2026): cuenta primero (Google en un
// toque), 3 pantallas que MUESTRAN lo que hace Pablo, el demo sin traba, 2
// preguntas + la primera meta, un plan que repite lo que eligió y el pago al
// final. Fuente de verdad: el Figma «Propuesta v2» (13 pantallas).
const STEP_ORDER = [
  "entry", // ¡Hola! Soy Pablo · Empezar gratis
  "step-cuenta", // Crea tu cuenta: Google o correo
  "step-cuenta-password", // Cuenta con correo (solo si elige correo)
  "step-cuenta-codigo", // Código de 6 dígitos que abre la sesión (solo con correo)
  "step-hace-1", // Lo que hace Pablo 1/3: anota gastos
  "step-hace-2", // Lo que hace Pablo 2/3: en qué se va tu plata
  "step-hace-3", // Lo que hace Pablo 3/3: metas
  "step-4", // Pruébalo tú (Continuar siempre activo)
  "step-lograr", // ¿Qué quieres lograr? (varias)
  "step-meta", // Tu primera meta
  "step-finmes", // ¿Cómo llegas a fin de mes?
  "step-analizando", // Armando tu plan…
  "step-plan", // Tu plan con Pablo
  "step-premium", // Premium: 1 mes, 6 meses, 1 año · «Continuar al pago» abre el pago en la app
];

/** Pasos retirados → el que los reemplaza (sesiones guardadas antes del cambio). */
const PASOS_RETIRADOS = {
  "step-cuenta-nombre": "step-cuenta-password",
  "step-cuenta-correo": "step-cuenta-password",
  "step-3": "step-hace-1",
  "step-12": "step-lograr",
  "step-15": "step-meta",
  "step-resumen": "step-plan",
  "step-18b": "step-premium",
  "step-cuenta-pago": "step-premium",
};

/** «Saltar» (barra de arriba, como en el Figma): adónde lleva en cada pantalla.
 * Lo que no está aquí avanza a la siguiente. */
const SALTAR_A = {
  "step-cuenta": "step-hace-1",
  "step-cuenta-password": "step-hace-1",
  "step-hace-1": "step-4",
  "step-hace-2": "step-4",
  "step-hace-3": "step-4",
};

/** Pantallas que avanzan solas (ms) mientras nadie las toque. */
const AUTO_AVANCE = { "step-hace-1": 4000, "step-hace-2": 4000 };

/** Configuración de topbar por pantalla. */
const STEP_FLAGS = {
  "step-primer": { showTopbar: false, showSkip: false },
  entry: { showTopbar: false, showSkip: false },
  "step-fiesta": { showTopbar: false, showSkip: false },
  "step-fuente": { showTopbar: true, showSkip: false },
  "step-porque": { showTopbar: true, showSkip: false },
  "step-2": { showTopbar: false, showSkip: true },
  "step-3": { showTopbar: false, showSkip: true },
  "step-4": { showTopbar: true, showSkip: true },
  "step-5": { showTopbar: false, showSkip: false },
  "step-6": { showTopbar: true, showSkip: true },
  "step-7": { showTopbar: true, showSkip: true },
  "step-8": { showTopbar: true, showSkip: true },
  "step-nuevo-1": { showTopbar: true, showSkip: true },
  "step-9": { showTopbar: true, showSkip: true },
  "step-10": { showTopbar: true, showSkip: true },
  "step-11": { showTopbar: true, showSkip: true },
  "step-12": { showTopbar: true, showSkip: true },
  "step-13": { showTopbar: true, showSkip: true },
  "step-nuevo-2": { showTopbar: true, showSkip: true },
  "step-nuevo-3B": { showTopbar: true, showSkip: true },
  "step-14": { showTopbar: true, showSkip: true },
  "step-15": { showTopbar: true, showSkip: true },
  "step-nuevo-4": { showTopbar: true, showSkip: true },
  "step-analizando": { showTopbar: true, showSkip: false },
  "step-resumen": { showTopbar: true, showSkip: false },
  "step-16": { showTopbar: true, showSkip: false },
  "step-17": { showTopbar: true, showSkip: true },
  "step-18": { showTopbar: true, showSkip: false },
  "step-18b": { showTopbar: true, showSkip: false },
  "step-cuenta-password": { showTopbar: true, showSkip: false },
  "step-cuenta-codigo": { showTopbar: true, showSkip: false },
  "step-cuenta-pago": { showTopbar: true, showSkip: false },
  // v2 (Figma: «Saltar» arriba en todas menos Bienvenida y Armando tu plan)
  "step-cuenta": { showTopbar: true, showSkip: true },
  "step-hace-1": { showTopbar: true, showSkip: true },
  "step-hace-2": { showTopbar: true, showSkip: true },
  "step-hace-3": { showTopbar: true, showSkip: true },
  "step-lograr": { showTopbar: true, showSkip: true },
  "step-meta": { showTopbar: true, showSkip: true },
  "step-finmes": { showTopbar: true, showSkip: true },
  "step-plan": { showTopbar: true, showSkip: true },
  "step-premium": { showTopbar: true, showSkip: true },
};

/** Progreso proporcional real: posición en el flujo lineal. */
function progressFor(stepId) {
  const i = STEP_ORDER.indexOf(stepId);
  if (i <= 0) return 0;
  return Math.round((i / (STEP_ORDER.length - 1)) * 100);
}

/** Marca de "ya llegó a la nota" (step-18). Es LA condición para saltarse el
 * onboarding (Rodrigo, 20-ago): antes bastaba pasar la primera pregunta y un
 * visitante que volvía caía directo en pantallas de pago que nunca vio. Ahora
 * quien no llegó a la nota siempre arranca desde el inicio (sus respuestas se
 * conservan), y quien sí llegó retoma en la nota o donde se quedó. */
const NOTA_VISTA_KEY = "pablo_nota_vista";
const RETURNING_START_STEP = "step-premium";

/* ------------------------------------------------------------------ */
/* Métricas (PostHog)                                                  */
/* ------------------------------------------------------------------ */

function track(event, props = {}) {
  try {
    window.posthog?.capture(event, props);
  } catch (e) {
    console.warn("[Pablo] No se pudo enviar métrica:", e);
  }
}

// Meta Pixel: el onboarding es una SPA (un solo PageView al entrar), así que
// el avance por step se envía como evento personalizado para poder medirlo en Meta.
function fbqTrack(event, props = {}) {
  try {
    window.fbq?.("trackCustom", event, props);
  } catch (e) {
    console.warn("[Pablo] No se pudo enviar evento a Meta Pixel:", e);
  }
}

class OnboardingEngine {
  currentStepId = STEP_ORDER[0];
  history = [];
  answers = {};
  steps = null;
  topbar = null;
  progressFill = null;
  progressTrack = null;
  skipBtn = null;

  init() {
    // Plan y oferta que llegan por URL (/onboarding?plan=anual&oferta=millonaria,
    // desde la landing de la Oferta Millonaria). Se guardan antes de todo para
    // que el paywall (step-18) ya sepa qué mostrar y con qué plan preseleccionado.
    this.leerParametrosDeOferta();

    this.steps = document.querySelectorAll(".step");
    this.topbar = document.getElementById("topbar");
    this.progressFill = document.getElementById("progressFill");
    this.progressTrack = document.getElementById("progressTrack");
    this.skipBtn = document.getElementById("topbarSkip");

    if (!this.steps || this.steps.length === 0) {
      console.warn("[Pablo] No se encontraron steps en el DOM.");
      return;
    }

    this.steps.forEach((s) => {
      s.setAttribute("inert", "");
      s.setAttribute("aria-hidden", "true");
    });

    // Restaurar sesión en curso (recarga de página). Las respuestas también
    // viven en localStorage para sobrevivir cierres de navegador: primero se
    // cargan las duraderas y encima las de la sesión actual (más recientes).
    const savedStep = sessionStorage.getItem("pablo_current_step");
    const savedHistory = sessionStorage.getItem("pablo_history");
    const savedAnswers = sessionStorage.getItem("pablo_answers");
    const durableAnswers = localStorage.getItem("pablo_answers_v1");
    if (savedHistory) {
      try {
        this.history = JSON.parse(savedHistory);
      } catch {}
    }
    if (durableAnswers) {
      try {
        this.answers = { ...JSON.parse(durableAnswers) };
      } catch {}
    }
    if (savedAnswers) {
      try {
        this.answers = { ...this.answers, ...JSON.parse(savedAnswers) };
      } catch {}
    }

    // Reanudación gateada por la nota: sin esa marca, ni el paso guardado ni
    // ningún atajo aplican — se entra por el principio, con las respuestas
    // anteriores ya cargadas.
    const notaVista = localStorage.getItem(NOTA_VISTA_KEY) === "1";
    // Pasos que ya no existen en esta versión (nombre y correo se fusionaron en
    // step-cuenta-password): con uno guardado, goTo no lo encuentra y la
    // pantalla queda en blanco. Se traducen al paso que los reemplaza.
    const vigente = (id) => { const v = PASOS_RETIRADOS[id] || id; return STEP_ORDER.includes(v) ? v : null; };
    this.history = Array.isArray(this.history) ? this.history.map(vigente).filter(Boolean) : [];
    const pasoGuardado = savedStep ? vigente(savedStep) : null;
    let initial = notaVista ? (pasoGuardado || RETURNING_START_STEP) : STEP_ORDER[0];
    // Vuelta de «Continuar con Google»: el script de step-cuenta-password ya
    // guardó la sesión; la cuenta existe, así que se sigue con lo que hace Pablo.
    // Recorrido nuevo desde el inicio: las preguntas de la v2 salen en blanco
    // (antes se pintaban marcadas con las respuestas de una visita anterior).
    if (initial === STEP_ORDER[0] && !savedStep) {
      ["objetivos", "metaNombre", "metaMonto", "metaMensual", "metaGuardada", "finDeMes"].forEach(
        (k) => delete this.answers[k]
      );
      sessionStorage.removeItem("pablo_meta_operacion");
    }
    const vueltaGoogle = sessionStorage.getItem("pablo_google_volvio");
    if (vueltaGoogle) {
      sessionStorage.removeItem("pablo_google_volvio");
      this.history = vueltaGoogle === "1" ? ["entry", "step-cuenta"] : ["entry"];
      // Si Google falló, se vuelve al selector de cuenta con el aviso.
      initial = vueltaGoogle === "1" ? "step-hace-1" : "step-cuenta";
    }

    this.goTo(initial);
    this.bindGlobalHandlers();
    track("onboarding_started", {
      is_returning_user: notaVista,
      initial_step_id: initial,
      is_resumed_session: !!savedStep,
    });
    console.log("[Pablo] Onboarding engine iniciado ✓");
  }

  next() {
    // Guard anti-spam: mientras corre la animación de entrada (stepIn 0.4s) no
    // se aceptan más avances, si no el usuario salta pasos machacando Continuar.
    if (this.isTransitioning) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const nextId = this.resolveNextStep();
    if (nextId) {
      this.history.push(this.currentStepId);
      this.goTo(nextId);
    }
  }

  skip() {
    track("onboarding_skipped", { step_id: this.currentStepId });
    if (this.isTransitioning) return;
    // En Premium, «Saltar» es seguir con Gratis. Sin Gratis (variante
    // sin_gratis del experimento) entra igual, por pabloEntrarSinPagar; al
    // afiliado no se le muestra «Saltar» aquí (ver updateTopbar).
    if (this.currentStepId === "step-premium") {
      if (document.documentElement.classList.contains("afiliado")) return;
      if (window.pabloAB?.sinGratis?.()) window.pabloEntrarSinPagar?.("step-premium");
      else window.pabloSeguirGratis?.();
      return;
    }
    const destino = SALTAR_A[this.currentStepId];
    if (destino) {
      this.history.push(this.currentStepId);
      this.goTo(destino);
      return;
    }
    this.next();
  }

  prev() {
    if (this.isTransitioning) return;
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    const prevId = this.history.pop();
    if (prevId) {
      track("onboarding_back", { from_step_id: this.currentStepId, to_step_id: prevId });
      this.goTo(prevId);
    } else {
      // Sin historial: la flecha funciona como salida (patrón Duolingo, sin X)
      this.exitDirect();
    }
  }

  goTo(stepId) {
    const flags = STEP_FLAGS[stepId];
    if (!flags) {
      console.warn(`[Pablo] Step no encontrado en config: ${stepId}`);
      return;
    }
    this.steps?.forEach((s) => {
      s.classList.remove("active");
      s.setAttribute("aria-hidden", "true");
      s.setAttribute("inert", "");
    });
    const el = document.querySelector(`[data-step="${stepId}"]`);
    if (!el) {
      console.warn(`[Pablo] Elemento DOM no encontrado: ${stepId}`);
      return;
    }
    el.classList.add("active");
    el.setAttribute("aria-hidden", "false");
    el.removeAttribute("inert");
    // Bloquea nuevos avances/retrocesos hasta que termine la animación (0.4s).
    this.isTransitioning = true;
    clearTimeout(this._transLock);
    this._transLock = setTimeout(() => { this.isTransitioning = false; }, 420);
    this.currentStepId = stepId;
    this.updateTopbar(flags);
    this.updateProgress(progressFor(stepId));
    el.scrollTop = 0;

    if (stepId === "step-16") this.initStep16();
    if (stepId === "step-fiesta") this.initFiesta();
    if (stepId === "step-porque") this.initPorque();
    // Pablo "analizando": pantalla de transición, avanza sola. 1.3→2.4s
    // (Rodrigo, r7): "que tarde 2 segundos mejor o un poco más, que la
    // persona sienta que en verdad estamos calculando sus resultados".
    if (stepId === "step-analizando") {
      clearTimeout(this._analizando);
      this._analizando = setTimeout(() => {
        if (this.currentStepId === "step-analizando") this.next();
      }, 2400);
    }
    // Lo que hace Pablo: avanza solo cada 4 s (y con deslizar). Se cancela si
    // la persona ya se movió de pantalla.
    clearTimeout(this._autoAvance);
    if (AUTO_AVANCE[stepId] && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this._autoAvance = setTimeout(() => {
        if (this.currentStepId === stepId) this.next();
      }, AUTO_AVANCE[stepId]);
    }
    // Pantallas que se arman con las respuestas al entrar.
    if (stepId === "step-plan") window.pabloPlanPintar?.();
    if (stepId === "step-meta") window.pabloMetaPintar?.();
    // El resumen de pago se actualiza al ENTRAR al step (también cubre la
    // recarga de página: antes solo lo disparaba el step del código y al
    // recargar nadie montaba el widget). pabloPagoArrancar deduplica con su
    // guard interno si el step del código ya lo llamó.
    if (stepId === "step-cuenta-pago") window.pabloPagoArrancar?.();

    // Preguntas con CTA condicionado: la clave es la respuesta que habilita
    // Continuar (comparación con undefined: hasDebt=false también habilita).
    const GATED = {
      "step-fuente": "referralSource",
      "step-porque": "goalReason",
      "step-6": "age",
      "step-finmes": "finDeMes",
      "step-7": "budgetingExp",
      "step-9": "moneyClarity",
      "step-11": "registrationPref",
      "step-12": "hasDebt",
      "step-14": "cashFlow",
      "step-15": "hasSavingsGoal",
    };
    if (GATED[stepId]) {
      this.gateCta(stepId, this.answers[GATED[stepId]] !== undefined);
    }
    // Varias respuestas: Continuar se habilita con al menos una marcada.
    if (stepId === "step-lograr") {
      this.gateCta(stepId, (this.answers.objetivos ?? []).length > 0);
    }

    // La marca de reanudación nace recién al llegar a la nota (step-18).
    if (stepId === "step-premium") {
      localStorage.setItem(NOTA_VISTA_KEY, "1");
    }

    track("onboarding_screen_viewed", {
      step_id: stepId,
      step_index: STEP_ORDER.indexOf(stepId),
      progress_percent: progressFor(stepId),
    });

    fbqTrack("OnboardingStep", {
      step_id: stepId,
      step_index: STEP_ORDER.indexOf(stepId),
      progress_percent: progressFor(stepId),
    });

    if (stepId === "step-premium" && !sessionStorage.getItem("pablo_paywall_seen")) {
      sessionStorage.setItem("pablo_paywall_seen", "1");
      track("onboarding_completed", {
        steps_navigated: this.history.length + 1,
        main_goal: this.answers.mainGoal,
        age: this.answers.age,
        stress_level: this.answers.stressLevel,
        has_debt: this.answers.hasDebt,
        has_savings_goal: this.answers.hasSavingsGoal,
        cash_flow: this.answers.cashFlow,
        money_clarity: this.answers.moneyClarity,
      });
      fbqTrack("OnboardingCompleted", { main_goal: this.answers.mainGoal });
    }

    this.saveState();
  }

  saveState() {
    sessionStorage.setItem("pablo_current_step", this.currentStepId);
    sessionStorage.setItem("pablo_history", JSON.stringify(this.history));
    sessionStorage.setItem("pablo_answers", JSON.stringify(this.answers));
    // Copia duradera: sobrevive cierres de navegador (la sesión no).
    localStorage.setItem("pablo_answers_v1", JSON.stringify(this.answers));
  }

  /**
   * Además del evento, la respuesta se fija como person property en PostHog
   * (prefijo onboarding_). Así queda en el perfil y, como el distinct_id
   * viaja a la app por ?ph_did=, el usuario registrado conserva sus
   * respuestas del onboarding.
   *
   * La landing tiene person_profiles: 'identified_only', así que sin la
   * llamada a createPersonProfile() los anónimos no tendrían perfil y las
   * properties no persistirían. Se crea la primera vez que responden algo
   * en el onboarding (el intent es fuerte, no dispara para cualquier bounce).
   */
  persistAnswerToProfile(key, value) {
    try {
      window.posthog?.createPersonProfile?.();
      window.posthog?.setPersonProperties?.({ [`onboarding_${key}`]: value });
    } catch (e) {
      console.warn("[Pablo] No se pudo fijar person property:", e);
    }
  }

  setAnswer(key, value) {
    this.answers[key] = value;
    track("onboarding_answer_selected", {
      step_id: this.currentStepId,
      question: key,
      answer: value,
    });
    this.persistAnswerToProfile(key, value);
    this.saveState();
  }

  toggleAnswer(key, value) {
    const list = this.answers[key] ?? [];
    const selected = !list.includes(value);
    this.answers[key] = selected ? [...list, value] : list.filter((v) => v !== value);
    track("onboarding_answer_toggled", {
      step_id: this.currentStepId,
      question: key,
      option: value,
      selected,
    });
    this.persistAnswerToProfile(key, this.answers[key]);
    this.saveState();
  }

  getAnswers() {
    return { ...this.answers };
  }

  selectOption(el, key, value) {
    el
      .closest(".option-list, [role='radiogroup']")
      ?.querySelectorAll(".option-card")
      .forEach((c) => {
        c.classList.remove("selected");
        c.setAttribute("aria-checked", "false");
      });
    el.classList.add("selected");
    el.setAttribute("aria-checked", "true");
    this.setAnswer(key, value);
    // Habilitar el CTA del step actual (no el primero del documento)
    const cta =
      el.closest(".step")?.querySelector(".cta-footer .btn-primary") ??
      document.querySelector(".cta-footer .btn-primary");
    if (cta?.classList.contains("disabled")) {
      cta.classList.remove("disabled");
      cta.removeAttribute("disabled");
    }
    // Burbuja reactiva estilo Duolingo: si la opción trae data-bubble, la
    // mascota del step "responde" cambiando el texto con un pop.
    const bubbleText = el.dataset.bubble;
    const bubble = el.closest(".step")?.querySelector("[data-reactive-bubble]");
    if (bubbleText && bubble) {
      bubble.textContent = bubbleText;
      bubble.classList.remove("bubble-react");
      void bubble.offsetWidth; // reinicia la animación CSS
      bubble.classList.add("bubble-react");
    }
    // Auto-avance (Rodrigo, 24-ago): elegir una opción única YA es la
    // respuesta; obligar a presionar Continuar en cada pregunta es fricción.
    // Con burbuja reactiva se da un respiro para leerla; sin burbuja, un
    // beat corto para ver la selección marcada. El timeout se guarda para
    // cancelarlo si la persona re-elige rápido (no avanzar dos veces).
    if (!el.classList.contains("checkbox")) {
      clearTimeout(this._autoNext);
      const espera = bubbleText ? 900 : 300;
      const desde = this.currentStepId;
      this._autoNext = setTimeout(() => {
        if (this.currentStepId !== desde) return;
        // Si el clic fue casi al entrar al paso, el guard anti-spam de next()
        // (420ms desde goTo) aún puede estar activo y se tragaría este avance:
        // un único reintento tras 200ms cae siempre fuera del lock.
        if (this.isTransitioning) {
          this._autoNext = setTimeout(() => {
            if (this.currentStepId === desde) this.next();
          }, 200);
          return;
        }
        this.next();
      }, espera);
    }
  }

  toggleOption(el, value, key = "otherDebts") {
    if (el.classList.contains("selected")) {
      el.classList.remove("selected");
      el.setAttribute("aria-checked", "false");
    } else {
      el.classList.add("selected");
      el.setAttribute("aria-checked", "true");
    }
    this.toggleAnswer(key, value);
    if (this.currentStepId === "step-lograr") {
      this.gateCta("step-lograr", (this.answers.objetivos ?? []).length > 0);
    }
  }

  resolveNextStep() {
    const i = STEP_ORDER.indexOf(this.currentStepId);
    if (i === -1 || i >= STEP_ORDER.length - 1) return null;

    return STEP_ORDER[i + 1] ?? null;
  }

  updateTopbar(flags) {
    if (!this.topbar) return;
    this.topbar.classList.toggle("hidden", !flags.showTopbar);
    if (this.skipBtn) {
      // display (no visibility): oculto no ocupa espacio y la barra llega al borde
      // El afiliado no tiene Gratis: en Premium, «Saltar» no lleva a ningún lado.
      const sinSalida = this.currentStepId === "step-premium" && document.documentElement.classList.contains("afiliado");
      this.skipBtn.style.display = flags.showSkip && !sinSalida ? "" : "none";
    }
  }

  updateProgress(percent) {
    if (this.progressFill) this.progressFill.style.width = `${percent}%`;
    this.progressTrack?.setAttribute("aria-valuenow", String(percent));
  }

  bindGlobalHandlers() {
    window.pabloNext = () => this.next();
    window.pabloSkip = () => this.skip();
    window.pabloPrev = () => this.prev();
    window.pabloGoTo = (id) => this.goTo(id);
    window.pabloSelect = (el, key, value) => this.selectOption(el, key, value);
    window.pabloToggle = (el, value, key) => this.toggleOption(el, value, key);
    window.pabloExitDirect = () => this.exitDirect();
    window.pabloTrack = track;
    window.pabloGoApp = (stepId) => this.goToApp(stepId);
    window.onboarding = this;
  }

  /**
   * "¿Ya eres miembro?" → app (app.usapablo.com). El distinct_id viaja por URL
   * (?ph_did=...) porque los dominios no comparten cookies; la app lo usa
   * como bootstrap de PostHog para unir el recorrido anónimo con el usuario.
   */
  goToApp(stepId) {
    track("already_member_clicked", { step_id: stepId });
    let url = "https://app.usapablo.com/";
    try {
      const did = window.posthog?.get_distinct_id?.();
      if (did) url += `?ph_did=${encodeURIComponent(did)}`;
      // Huella del clic de Meta (_fbc/_fbp): un miembro que vuelve puede
      // terminar comprando otro plan, y sin esto esa venta queda huérfana.
      if (window.pabloConFbc) url = window.pabloConFbc(url);
      if (window.pabloConAfiliado) url = window.pabloConAfiliado(url);
    } catch {}
    window.location.href = url;
  }

  /* Salida directa: sin modal de confirmación (el progreso queda guardado
   * en session/localStorage, así que volver no pierde nada) */
  exitDirect() {
    track("onboarding_exited", { step_id: this.currentStepId, method: "direct" });
    window.location.href = "/";
  }

  /**
   * step-fiesta: dispara una explosión de confetti desde el centro.
   * Cada pieza recibe por CSS custom props su ángulo, distancia, color y
   * delay; la animación vive en custom.css (confettiBurst).
   */
  initFiesta() {
    // El texto celebra LO QUE eligió (venimos directo de la primera pregunta):
    // sin esto decía "¡Excelente elección!" después del saludo y no se
    // entendía qué elección (reporte de Rodrigo, 20-ago).
    const FRASES = {
      "gastos-hormiga": "¡Cazar gastos hormiga! Buena elección.",
      ahorrar: "¡Ahorrar más! Buena elección.",
      metas: "¡Avanzar hacia tus metas! Buena elección.",
      automatizar: "¡Automatizar tu plata! Buena elección.",
      deudas: "¡Ordenar tus deudas! Buena elección.",
      educacion: "¡Aprender de plata! Buena elección.",
    };
    const fiesta = document.querySelector('[data-step="step-fiesta"]');
    if (fiesta) {
      const frase = FRASES[this.answers.mainGoal] ?? "¡Buena elección!";
      fiesta.dataset.pabloDice = JSON.stringify([frase, "Vamos a lograrlo juntos."]);
      const burbuja = fiesta.querySelector("[data-pablo-burbuja]");
      if (burbuja) burbuja.textContent = frase;
    }

    const stage = document.querySelector('[data-step="step-fiesta"] .fiesta-confetti');
    if (!stage) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    stage.innerHTML = "";
    const colors = ["#fba920", "#f59e0b", "#2b2c64", "#4d4f88", "#e94f64", "#3fa643", "#5ec9f0"];
    const N = 44;
    for (let i = 0; i < N; i++) {
      const p = document.createElement("span");
      p.className = "confetti-piece";
      const angle = (i / N) * 2 * Math.PI + (Math.random() - 0.5) * 0.6;
      const dist = 120 + Math.random() * 240;
      p.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
      p.style.setProperty("--dy", `${Math.sin(angle) * dist * 0.75 - 60}px`);
      p.style.setProperty("--fall", `${140 + Math.random() * 180}px`);
      p.style.setProperty("--rot", `${(Math.random() - 0.5) * 900}deg`);
      p.style.setProperty("--delay", `${Math.random() * 0.12}s`);
      p.style.setProperty("--dur", `${1.6 + Math.random() * 1.2}s`);
      p.style.background = colors[i % colors.length];
      if (i % 3 === 0) p.style.borderRadius = "50%";
      if (i % 4 === 0) p.style.width = "7px";
      stage.appendChild(p);
    }
    // Limpieza al terminar (las piezas quedan invisibles igualmente)
    setTimeout(() => (stage.innerHTML = ""), 3400);
  }

  /**
   * step-porque: la pregunta de la burbuja se personaliza según el objetivo
   * elegido en step-primer (patrón Duolingo: "¿Por qué quieres aprender
   * inglés?" tras elegir inglés).
   */
  initPorque() {
    const QUESTIONS = {
      "gastos-hormiga": "¿Por qué quieres controlar tus gastos hormiga?",
      ahorrar: "¿Por qué quieres ahorrar más para el futuro?",
      metas: "¿Por qué quieres avanzar hacia tus metas?",
      automatizar: "¿Por qué quieres automatizar tus finanzas?",
      deudas: "¿Por qué quieres gestionar tus deudas?",
      educacion: "¿Por qué quieres educarte financieramente?",
    };
    const bubble = document.querySelector('[data-step="step-porque"] [data-reactive-bubble]');
    if (bubble) {
      bubble.textContent =
        QUESTIONS[this.answers.mainGoal] ?? "¿Por qué quieres mejorar tus finanzas?";
    }
  }

  /**
   * CTA condicionado: deshabilitado hasta que haya respuesta (si el usuario
   * vuelve atrás y ya respondió, se mantiene habilitado).
   */
  gateCta(stepId, answered) {
    const cta = document.querySelector(`[data-step="${stepId}"] .cta-footer .btn-primary`);
    if (!cta) return;
    cta.classList.toggle("disabled", !answered);
    if (answered) cta.removeAttribute("disabled");
    else cta.setAttribute("disabled", "");
  }

  /**
   * step-16: marca automáticamente las funciones sugeridas según las
   * respuestas, primero las relevantes y luego el resto, escalonadas.
   */
  initStep16() {
    const { age, budgetingExp, moneyClarity, registrationPref, hasDebt, cashFlow, hasSavingsGoal } =
      this.answers;
    const relevant = new Set();
    if (registrationPref === "whatsapp") relevant.add("whatsapp");
    if (moneyClarity === "siempre" || moneyClarity === "a-veces") {
      relevant.add("presupuesto");
      relevant.add("categorias");
      relevant.add("resumen");
    }
    if (hasDebt === true) relevant.add("deuda");
    if (cashFlow === "siempre" || cashFlow === "a-veces") {
      relevant.add("presupuesto");
      relevant.add("categorias");
    }
    if (hasSavingsGoal === "si" || hasSavingsGoal === "quiero-empezar") {
      relevant.add("metas");
      relevant.add("resumen");
    }
    if (budgetingExp === "primera-vez") {
      relevant.add("presupuesto");
      relevant.add("resumen");
    }
    if (budgetingExp === "app" || budgetingExp === "excel" || budgetingExp === "manual") {
      relevant.add("resumen");
    }
    if (age === "menor-18" || age === "18-24") relevant.add("metas");
    if (age === "35-50" || age === "mayor-50") {
      relevant.add("deuda");
      relevant.add("presupuesto");
    }

    const all = ["whatsapp", "presupuesto", "deuda", "categorias", "resumen", "metas"];
    document
      .querySelectorAll('[data-step="step-16"] .option-card.checkbox')
      .forEach((c) => {
        c.setAttribute("aria-checked", "false");
        c.classList.remove("selected");
      });

    const check = (value) => {
      const card = document.querySelector(`[data-step="step-16"] [data-fn="${value}"]`);
      if (card) {
        card.setAttribute("aria-checked", "true");
        card.classList.add("selected");
      }
    };

    const first = all.filter((v) => relevant.has(v));
    const rest = all.filter((v) => !relevant.has(v));
    const stepMs = 180;
    const pauseMs = 220;
    first.forEach((v, i) => setTimeout(() => check(v), i * stepMs));
    const offset = first.length * stepMs + pauseMs;
    rest.forEach((v, i) => setTimeout(() => check(v), offset + i * stepMs));
  }

  /**
   * Lee ?plan=, ?oferta= y ?codigo= de la URL y los deja en sessionStorage.
   *   plan=semanal|mensual|anual → "pablo_plan_elegido" (lo usa el registro y
   *     el checkout; step-18 lo respeta como selección por defecto).
   *   oferta=millonaria → "pablo_oferta_millonaria" = "1", que hace que el
   *     paywall final muestre el recap de la Oferta Millonaria completa.
   *   codigo=MONEDA-XXXXXX → "pablo_codigo_descuento" (código de descuento;
   *     la app conserva el código para revisar sus condiciones antes del pago).
   */
  leerParametrosDeOferta() {
    try {
      const params = new URLSearchParams(window.location.search);
      const plan = params.get("plan");
      if (plan && ["free", "semanal", "mensual", "anual"].includes(plan)) {
        sessionStorage.setItem("pablo_plan_elegido", plan);
      }
      if (params.get("oferta") === "millonaria") {
        sessionStorage.setItem("pablo_oferta_millonaria", "1");
      }
      const codigo = (params.get("codigo") || "").trim().toUpperCase();
      if (codigo) sessionStorage.setItem("pablo_codigo_descuento", codigo);
    } catch {}
  }

  getCurrentStep() {
    return this.currentStepId;
  }
}

const engine = new OnboardingEngine();
engine.init();

// Elegir Gratis limpia cualquier intención de pago anterior antes del registro.
window.pabloSeguirGratis = function () {
  sessionStorage.setItem("pablo_plan_elegido", "free");
  sessionStorage.removeItem("pablo_codigo_descuento");
  window.pabloCuentaIrAlPago?.();
};

// Experimento onboarding-gratis, variante sin_gratis (Sandra 11-nov-2026): no
// se ofrece Gratis, pero quien no paga entra a la app con la cuenta que ya
// creó en step-cuenta-password, por un enlace discreto que no nombra Gratis.
// Mismo destino que «Seguir con Gratis»; el evento mide cuántos lo usan.
window.pabloEntrarSinPagar = function (paso) {
  track("onboarding_entrar_sin_pagar", { step_id: paso });
  window.pabloSeguirGratis();
};
