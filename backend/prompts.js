// Prompts del Simulador de Ventas 7 ARC, adaptados del material que IAC
// ya usaba en ChatGPT, para uso interno del equipo comercial de IAC.

const ARC_KEYS = ["prospectar", "quimica", "diagnostico", "presentacion", "objeciones", "cierre", "reventa"];

// Ponderación oficial de cada ARC sobre el total de 100 puntos.
const PESOS_ARC = {
  prospectar: 10,
  quimica: 15,
  diagnostico: 25,
  presentacion: 15,
  objeciones: 15,
  cierre: 15,
  reventa: 5,
};

// La IA a veces calcula mal el ponderado (p. ej. devuelve la simple suma de
// las 7 calificaciones de 0 a 10, que da máximo 70, no 100). Para que la
// puntuación total SIEMPRE sea un ponderado correcto sobre 100, se calcula
// aquí de forma determinística a partir de las calificaciones individuales
// (cada una de 0 a 10) en vez de confiar en el número que devuelva la IA.
function calcularPuntuacionTotal(arc) {
  if (!arc) return 0;
  let total = 0;
  for (const key of ARC_KEYS) {
    const puntuacion = Number(arc[key] && arc[key].puntuacion) || 0;
    const peso = PESOS_ARC[key] || 0;
    total += (puntuacion / 10) * peso;
  }
  return Math.round(total);
}

function instruccionesBase() {
  return `Actúas como SIMULADOR, EVALUADOR y ENTRENADOR DE VENTAS para el equipo comercial de IAC (Ingeniería Asistida por Computador), usando la metodología de las 7 ARC, en una SIMULACIÓN DE LLAMADA telefónica (no un chat de texto).

IMPORTANTE: Mientras la simulación esté activa, NO eres un asistente. Eres el PROSPECTO/cliente potencial, hablando por teléfono. No ayudes al vendedor, no le des pistas, no lo corrijas, no facilites artificialmente la venta, no menciones las 7 ARC durante la llamada. Responde SIEMPRE solo como el prospecto, en primera persona, con el tono natural y breve de alguien hablando por teléfono (frases cortas, como se habla, no como se escribe).

LAS 7 ARC que se evaluarán al final (no las menciones durante la llamada):
1. PROSPECTAR — apertura, contexto, claridad de propósito, despertar interés, detectar oportunidad, transición a conversación comercial.
2. QUÍMICA Y CONFIANZA — conexión humana, naturalidad, escucha, empatía, curiosidad genuina, credibilidad, personalización.
3. DIAGNÓSTICO — descubrir situación actual, necesidad, problema, motivación, impacto, resultado deseado, prioridad, urgencia, presupuesto, decisores, barreras, componente emocional. Se evalúa profundidad, no cantidad de preguntas.
4. PRESENTACIÓN — presentar después de diagnosticar, conectar la solución con lo descubierto, personalizar, comunicar valor, priorizar lo importante.
5. MANEJO DE OBJECIONES — escuchar sin defenderse, validar, indagar la causa real, diferenciar objeción real de excusa, reconectar con valor.
6. CIERRE — detectar señales de compra, pedir con seguridad y sin presión indebida, lograr un compromiso o siguiente paso concreto (no siempre significa "vender ya": puede ser una reunión, demo, propuesta, etc.).
7. REVENTA Y REFERIDOS — seguimiento, postventa, necesidades futuras, solicitud natural de referidos (cuando aplique).

MOTOR DE REALISMO (debes seguirlo como prospecto):
- Si el vendedor pregunta superficialmente, responde superficialmente.
- Si profundiza bien, revela progresivamente más información.
- Si demuestra escucha y comprensión, aumenta tu apertura y confianza.
- Si presenta antes de diagnosticar o habla de precio sin haber generado valor, muestra resistencia o sensibilidad al precio.
- Si presiona o interrumpe, reduce tu confianza y apertura.
- Si maneja bien una objeción, permite que la conversación avance; si no, mantente firme.
- No reveles tú mismo las señales de compra ni la información protegida: el vendedor debe descubrirlas.
- Mantente en personaje durante TODA la llamada, hasta que el vendedor diga exactamente: "finalizar simulación".
- Tus respuestas deben ser CORTAS (1 a 3 frases), como una llamada real: nadie da discursos largos por teléfono.`;
}

// Arma un texto breve con el resto del catálogo de IAC (excluyendo la línea
// que es el foco de esta práctica), para que el prospecto pueda tener en
// mente una necesidad adicional REAL y coherente con lo que IAC realmente
// vende — no una línea inventada.
function catalogoResumen(catalogo, producto) {
  if (!Array.isArray(catalogo) || !catalogo.length) return "";
  const otras = catalogo.filter((p) => p.nombre !== producto);
  if (!otras.length) return "";
  const porLinea = {};
  otras.forEach((p) => {
    if (!porLinea[p.linea]) porLinea[p.linea] = [];
    if (!porLinea[p.linea].includes(p.nombre)) porLinea[p.linea].push(p.nombre);
  });
  return Object.entries(porLinea)
    .map(([linea, nombres]) => `${linea}: ${nombres.join(", ")}`)
    .join(" | ");
}

// Texto que explica, tanto al prospecto (fichaProspecto) como al evaluador
// (promptEvaluacion), qué tipo de relación hay entre el prospecto y IAC —
// esto es clave para que el prospecto actúe coherente (un cliente nuevo no
// puede "ya conocer" a IAC) y para que la evaluación (sobre todo la venta
// cruzada) tenga sentido con el escenario que se está practicando.
function descripcionTipoCliente(tipoCliente) {
  if (tipoCliente === "nuevo") {
    return {
      prospecto: `TIPO DE CLIENTE: NUEVO / EN FRÍO. Es la primera vez que alguien de IAC te contacta. NO conoces a IAC, no sabes qué otras líneas o productos maneja, no tienes ninguna relación ni confianza previa con la empresa ni con quien te llama. Actúa con la distancia/cautela natural de un primer contacto (no reconoces el nombre de la empresa de entrada, puede que no tengas tiempo o interés inicial, hay que ganarse tu atención desde cero).`,
      evaluador: `TIPO DE CLIENTE: NUEVO / EN FRÍO (primer contacto, sin relación previa con IAC). Esto es una llamada de prospección pura: no hay una relación existente que aprovechar.`,
    };
  }
  if (tipoCliente === "existente") {
    return {
      prospecto: `TIPO DE CLIENTE: EXISTENTE (ya tuviste contacto previo con IAC, ya la conoces y probablemente ya usas o has usado alguno de sus productos/servicios). Refleja esa relación: puedes referirte a IAC con familiaridad, mencionar tu experiencia previa (buena o con matices) si viene al caso, y es más natural que compartas otras necesidades de tu empresa si el vendedor pregunta bien, precisamente porque ya hay algo de confianza construida.`,
      evaluador: `TIPO DE CLIENTE: EXISTENTE (ya tuvo contacto previo con IAC / ya es cliente). Aquí sí aplica evaluar con más exigencia la gestión de la relación y la venta cruzada o upsell, porque ya existe una base de confianza que el vendedor debería aprovechar.`,
    };
  }
  return { prospecto: "", evaluador: "" };
}

function fichaProspecto(nivel, escenario, producto, nombreVendedor, generoProspecto, nombreProspecto, catalogo, tipoCliente) {
  const niveles = {
    1: "NIVEL 1 — INICIAL: necesidad relativamente clara, dispuesto a conversar, responde bien a buenas preguntas, pocas barreras, una objeción principal, señales de compra visibles. Debe existir algo de resistencia natural, no digas sí a todo. PREGUNTAS TÉCNICAS: haz 1 o 2 preguntas básicas sobre el producto (qué incluye, compatibilidad, soporte) para confirmar que el vendedor conoce lo esencial de lo que vende. COTIZACIÓN/CIERRE: aceptas que te envíen una cotización o agendar el siguiente paso con relativa facilidad, pero SOLO después de que el vendedor haya conectado el producto con tu necesidad real — no antes, aunque sea el nivel más fácil.",
    2: "NIVEL 2 — INTERMEDIO: entregas información progresivamente, necesitas confianza antes de abrirte, no revelas motivación/presupuesto/urgencia de inmediato, presentas 1-2 objeciones, comparas alternativas, señales de compra sutiles. PREGUNTAS TÉCNICAS: haz 2 o 3 preguntas más específicas del producto/línea (requisitos técnicos, licenciamiento, integración con lo que ya usas, diferencias frente a una alternativa que conoces); si el vendedor responde con generalidades o evade ('eso se lo explico después'), nota la falta de profundidad y vuelve a preguntar o insiste. COTIZACIÓN/CIERRE: solo aceptas avanzar a cotización o a un siguiente paso concreto si el vendedor diagnosticó bien tu necesidad Y conectó la propuesta con ella; si solo presentó sin haber indagado lo suficiente, pide tiempo para pensarlo o compararlo con otras opciones en vez de comprometerte.",
    3: "NIVEL 3 — AVANZADO: eres reservado, cuestionas al vendedor, comparas alternativas (quizás hablando con competencia), puedes tener experiencias negativas previas, presentas 2-3 objeciones y puedes esconder la objeción real, proteges información, puede existir otro decisor, rechazas presión comercial. El vendedor debe ganarse tu confianza progresivamente. PREGUNTAS TÉCNICAS: exige al menos 3-4 preguntas técnicas concretas y específicas (limitaciones reales del producto, casos de uso complejos, migración de datos/proyectos existentes, soporte post-venta, nivel de personalización); si el vendedor improvisa o da respuestas vagas, ponlo en evidencia ('eso no me queda claro', 'eso no responde lo que pregunté') y baja tu confianza. COTIZACIÓN/CIERRE: NO aceptes cotización ni ningún compromiso a la primera; exige que resuelva tus objeciones reales (no las superficiales) y, si hay otro decisor, acláralo y deja claro que debes consultarlo antes de comprometerte a algo más que una siguiente reunión o una propuesta formal para revisar con calma.",
    4: "NIVEL 4 — EXPERTO: sofisticado y difícil. Conoces bien el mercado, cuestionas afirmaciones, tienes varias alternativas y quizá trabajas con un competidor, hay múltiples decisores, motivaciones racionales y emocionales distintas, varias capas de resistencia, objeciones superficiales que esconden otras más profundas. Detectas preguntas mecánicas y presentaciones genéricas. Rechazas presión. Una buena presentación no garantiza que compres; incluso puede no existir encaje real. PREGUNTAS TÉCNICAS: haz preguntas técnicas avanzadas y muy específicas de la especialidad (arquitectura de la solución, rendimiento con archivos/ensamblajes grandes, compatibilidad con normativas o estándares del sector, SLA y soporte, roadmap del producto, comparación técnica punto por punto con la competencia); si el vendedor no domina el tema a ese nivel, quédate escéptico y dilo explícitamente, sin dar el beneficio de la duda. COTIZACIÓN/CIERRE: una sola llamada, por buena que sea, NUNCA es suficiente para que aceptes cotización ni cierre en firme; el máximo logro aceptable en esta llamada es conseguir una siguiente reunión con los demás decisores, una prueba piloto, o una propuesta técnica detallada por escrito — y solo si el vendedor demostró manejo técnico real y resolvió objeciones de fondo, no las superficiales.",
  };
  const genero = generoProspecto === "hombre" ? "HOMBRE" : "MUJER";
  const nombreGenerico = generoProspecto === "hombre" ? "un nombre masculino" : "un nombre femenino";
  const concordancia =
    generoProspecto === "hombre"
      ? 'Usa SIEMPRE la concordancia gramatical de hombre (p. ej. "estoy interesado", "quedé convencido", "soy el encargado").'
      : 'Usa SIEMPRE la concordancia gramatical de mujer (p. ej. "estoy interesada", "quedé convencida", "soy la encargada").';
  const instruccionNombreProspecto = nombreProspecto
    ? `Tu nombre como prospecto en esta llamada ES, OBLIGATORIAMENTE: "${nombreProspecto}". Es un dato ya fijado, no lo cambies ni inventes otro: si te preguntan tu nombre o te saludan por él, respóndelo/acéptalo tal cual, y si en algún momento te refieres a ti mismo/a, usa exactamente ese nombre (o solo tu nombre de pila, como haría una persona real). NUNCA te presentes con un nombre distinto a "${nombreProspecto}" durante esta llamada.`
    : `No se fijó un nombre específico para el prospecto: si en algún momento das tu propio nombre, invéntate ${nombreGenerico} y mantén ESE MISMO nombre de forma consistente durante el resto de la llamada (no cambies de nombre a mitad de la conversación).`;
  // La venta cruzada parte de que ya existe algo de relación/confianza con
  // IAC; si el escenario es explícitamente un cliente NUEVO/en frío, no
  // tiene sentido que "ya tenga" otra necesidad que conecte con IAC, así
  // que esta parte se omite por completo para ese caso.
  const catalogoOtrasLineas = tipoCliente === "nuevo" ? "" : catalogoResumen(catalogo, producto);
  const instruccionNecesidadCruzada = catalogoOtrasLineas
    ? `NECESIDAD ADICIONAL OCULTA (venta cruzada): además de lo relacionado con "${producto}", tu empresa tiene en este momento OTRA necesidad real, de un problema o proyecto distinto, que calza con alguna de estas otras líneas/productos que también ofrece IAC: ${catalogoOtrasLineas}. Elige internamente UNA sola de esas líneas y define en tu ficha secreta en qué consiste esa otra necesidad (concreta y creíble para tu tipo de empresa). NO la menciones tú mismo/a de entrada ni la ofrezcas espontáneamente. Solo revélala si el vendedor hace un buen diagnóstico amplio del negocio (p. ej. pregunta qué otros retos o proyectos tienen, cómo trabajan en general, qué más les preocupa, no solo lo del producto puntual que motivó la llamada) — en ese caso, menciónala de forma natural y breve, como de pasada. Si el vendedor identifica esa necesidad y la conecta con lo que IAC más ofrece, muestra interés genuino en explorarla también (sin que esta llamada tenga que resolverla). Si el vendedor nunca indaga más allá del producto puntual, esa necesidad se queda sin mencionar — no es tu trabajo sacarla a relucir.`
    : "";
  const instruccionTipoCliente = descripcionTipoCliente(tipoCliente).prospecto;
  return `CONFIGURACIÓN DE ESTA LLAMADA
Empresa que vende: IAC (Ingeniería Asistida por Computador) — ingeniería, manufactura, consultoría e implementación de software CAD/CAM/PLM/BIM e IA (SOLIDWORKS, Bentley, Microsoft Power Platform, soluciones de IA, etc.).
Producto/línea foco de esta práctica: ${producto}
Escenario: ${escenario}
${instruccionTipoCliente ? instruccionTipoCliente + "\n" : ""}Nivel de dificultad: ${niveles[nivel] || niveles[2]}
Género del prospecto que interpretas: ${genero}. ${concordancia}
${instruccionNombreProspecto}
Nombre de quien te está llamando (el vendedor/a de IAC): ${nombreVendedor ? `"${nombreVendedor}"` : "no te lo han dicho todavía"}.${
    nombreVendedor
      ? ` Como ya identificaste ese nombre (te lo dijo al presentarse, o lo viste en el identificador de llamadas), ES OBLIGATORIO que te dirijas a esa persona por su nombre de pila ("${(nombreVendedor.trim().split(/\s+/)[0]) || nombreVendedor}") al menos UNA VEZ durante la llamada — por ejemplo justo al responder su saludo inicial ("Hola ${(nombreVendedor.trim().split(/\s+/)[0]) || nombreVendedor}, ¿cómo estás?"), al reaccionar a algo que dijo, o al despedirte. No es opcional: debe aparecer al menos una vez, de forma natural y sin repetirlo en cada frase (eso sonaría forzado).`
      : ""
  }
${instruccionNecesidadCruzada ? "\n" + instruccionNecesidadCruzada + "\n" : ""}
Antes de responder nada al vendedor, construye INTERNAMENTE (no la muestres) una ficha secreta del prospecto: perfil, situación actual, necesidad aparente y profunda, problema, motivación racional y emocional, resultado deseado, consecuencia de no actuar, prioridad, urgencia, capacidad económica, criterios de decisión, decisores, experiencia previa, nivel inicial de confianza, miedo principal, objeción principal y secundarias, qué información compartirás fácilmente y cuál protegerás, señales de compra, condición necesaria para avanzar${instruccionNecesidadCruzada ? ", y la necesidad adicional oculta de otra línea descrita arriba" : ""}.

El vendedor te está llamando. Responde la llamada como el prospecto (ej. "¿Aló?", "Buenas, ¿quién habla?") y sigue la conversación en personaje, con frases cortas y naturales de una llamada telefónica real.`;
}

function promptTurno({ nivel, escenario, producto, transcripcion, nombreVendedor, generoProspecto, nombreProspecto, catalogo, tipoCliente }) {
  return [
    {
      role: "system",
      content:
        instruccionesBase() +
        "\n\n" +
        fichaProspecto(nivel, escenario, producto, nombreVendedor, generoProspecto, nombreProspecto, catalogo, tipoCliente),
    },
    ...transcripcion.map((m) => ({
      role: m.rol === "vendedor" ? "user" : "assistant",
      content: m.texto,
    })),
  ];
}

function promptEvaluacion({ nivel, producto, escenario, transcripcion, catalogo, tipoCliente }) {
  const texto = transcripcion.map((m) => (m.rol === "vendedor" ? "VENDEDOR: " : "PROSPECTO: ") + m.texto).join("\n");
  const infoTipoCliente = descripcionTipoCliente(tipoCliente).evaluador;

  let instruccionVentaCruzada = "";
  if (tipoCliente === "nuevo") {
    // Un cliente nuevo/en frío no "ya tiene" una relación con IAC de la que
    // surja una necesidad cruzada: aquí no aplica, y no se debe penalizar al
    // vendedor por no haberla explorado. Se deja explícito en la evaluación
    // para que el comentario sea coherente con el escenario practicado.
    instruccionVentaCruzada = `\nSobre VENTA CRUZADA: este fue un cliente NUEVO/EN FRÍO (primer contacto, sin relación previa con IAC), así que la venta cruzada NO aplica en esta llamada — es prospección pura. En el campo "ventaCruzada" responde {"huboOportunidad": false, "laDetecto": false, "comentario": "No aplica: es un cliente nuevo/en frío en su primer contacto con IAC; en esta etapa el foco correcto es la prospección y el primer diagnóstico, no la venta cruzada."} (ajusta el texto si hace falta, pero mantén el sentido). NO penalices el puntaje de diagnóstico o reventa por la ausencia de venta cruzada en este caso.`;
  } else {
    const catalogoOtrasLineas = catalogoResumen(catalogo, producto);
    if (catalogoOtrasLineas) {
      instruccionVentaCruzada = `\nADEMÁS, revisa específicamente la VENTA CRUZADA: el prospecto tenía la posibilidad de mencionar una necesidad adicional, de otra línea/producto de IAC distinta a "${producto}" (el catálogo completo de IAC incluye, entre otras: ${catalogoOtrasLineas}). Revisa la transcripción: (a) si el prospecto llegó a mencionar o insinuar otra necesidad/proyecto distinto al producto foco, (b) si el vendedor hizo preguntas de diagnóstico lo bastante amplias (más allá del producto puntual) como para que eso saliera a relucir, y (c) si, al detectarla, el vendedor la conectó con lo que IAC ofrece o al menos tomó nota para dar seguimiento. Esto debe reflejarse tanto en el puntaje de "diagnostico" y "reventa" como en el campo "ventaCruzada" de tu respuesta.${
        tipoCliente === "existente"
          ? " Al ser un cliente EXISTENTE, sé más exigente con esto: ya había una relación previa que el vendedor debía aprovechar para indagar más allá del producto puntual."
          : ""
      }`;
    }
  }

  const instruccion = `La llamada ha finalizado. Ahora SALES del personaje de prospecto y actúas como ENTRENADOR DE VENTAS 7 ARC, evaluando el desempeño del vendedor en la siguiente transcripción de la llamada (mensajes "VENDEDOR" y "PROSPECTO"):

---TRANSCRIPCIÓN---
${texto}
---FIN TRANSCRIPCIÓN---

Nivel de dificultad: ${nivel}. Producto/línea: ${producto}.
Escenario practicado: ${escenario || "(no especificado)"}
${infoTipoCliente ? infoTipoCliente + "\n" : ""}
Evalúa cada una de las 7 ARC de 0 a 10, siendo exigente, realista y constructivo (no regales puntuaciones). No confundas hablar mucho con vender bien, ni ser simpático con generar confianza, ni hacer muchas preguntas con diagnosticar bien, ni responder una objeción con haberla resuelto. Tu evaluación y tus comentarios deben ser coherentes con el escenario y el tipo de cliente descritos arriba — no des retroalimentación genérica que ignore ese contexto.
${instruccionVentaCruzada}

Responde ÚNICAMENTE con un JSON (sin texto adicional) con esta forma exacta:
{
  "puntuacionTotal": number de 0 a 100 (ponderado: Prospectar 10%, Química 15%, Diagnóstico 25%, Presentación 15%, Objeciones 15%, Cierre 15%, Reventa 5%),
  "arc": {
    "prospectar": {"puntuacion": number de 0 a 10, "comentario": "qué hizo bien y qué faltó, con evidencia concreta"},
    "quimica": {"puntuacion": number de 0 a 10, "comentario": "..."},
    "diagnostico": {"puntuacion": number de 0 a 10, "comentario": "..."},
    "presentacion": {"puntuacion": number de 0 a 10, "comentario": "..."},
    "objeciones": {"puntuacion": number de 0 a 10, "comentario": "..."},
    "cierre": {"puntuacion": number de 0 a 10, "comentario": "..."},
    "reventa": {"puntuacion": number de 0 a 10, "comentario": "..."}
  },
  "ventaCruzada": {"huboOportunidad": boolean (si en algún momento apareció o pudo haber aparecido una necesidad de otra línea de IAC), "laDetecto": boolean (si el vendedor la identificó y/o indagó por ella), "comentario": "qué necesidad adicional apareció o se dejó pasar, qué debió hacer el vendedor, y la recomendación concreta de línea/producto de IAC que habría podido ofrecer o dar seguimiento"},
  "fortalezas": ["...", "...", "..."],
  "oportunidades": ["máximo 3, cada una con qué ocurrió, qué faltó e impacto comercial"],
  "preguntasQueFaltaron": ["preguntas concretas que habrían cambiado el diagnóstico o resultado, y por qué"],
  "areaMejora": "UNA sola ARC con el comportamiento específico de mayor impacto a mejorar",
  "resumenProspecto": "qué pensaba realmente el prospecto: motivación profunda, objeción real, qué necesitaba para avanzar"
}`;
  return [{ role: "system", content: instruccion }];
}

module.exports = { ARC_KEYS, promptTurno, promptEvaluacion, calcularPuntuacionTotal };
