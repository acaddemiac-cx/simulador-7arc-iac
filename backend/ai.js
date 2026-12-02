// Capa de IA. Por defecto usa Groq (https://console.groq.com), que tiene una
// capa gratuita real (sin tarjeta de crédito, sin cobro). También soporta
// OpenAI y Azure OpenAI si en algún momento se prefiere cambiar:
//   AI_PROVIDER=groq   (por defecto) -> usa GROQ_API_KEY
//   AI_PROVIDER=openai                -> usa OPENAI_API_KEY (de pago)
//   AI_PROVIDER=azure                 -> usa AZURE_OPENAI_*  (de pago)
// El resto del backend (server.js) no necesita cambiar: siempre llama a
// generarTexto() / generarJSON() de este archivo.

const OpenAI = require("openai");
const store = require("./store");

const PROVIDER = (process.env.AI_PROVIDER || "groq").toLowerCase();

let client;
let modelo;

if (PROVIDER === "azure") {
  const endpoint = process.env.AZURE_OPENAI_ENDPOINT;
  const apiKey = process.env.AZURE_OPENAI_API_KEY;
  modelo = process.env.AZURE_OPENAI_DEPLOYMENT;
  if (!endpoint || !apiKey || !modelo) {
    console.error("Faltan variables de Azure OpenAI (AZURE_OPENAI_ENDPOINT / AZURE_OPENAI_API_KEY / AZURE_OPENAI_DEPLOYMENT) en .env");
  }
  client = new OpenAI({
    apiKey,
    baseURL: `${endpoint}/openai/deployments/${modelo}`,
    defaultQuery: { "api-version": "2024-06-01" },
    defaultHeaders: { "api-key": apiKey },
  });
} else if (PROVIDER === "openai") {
  const apiKey = process.env.OPENAI_API_KEY;
  modelo = process.env.OPENAI_MODEL || "gpt-4o-mini";
  if (!apiKey) {
    console.error("Falta OPENAI_API_KEY en .env");
  }
  client = new OpenAI({ apiKey });
} else {
  // Groq: API gratuita, compatible con el SDK de OpenAI (mismo formato).
  // Nota: llama-3.3-70b-versatile fue descontinuado por Groq el 16/08/2026.
  // openai/gpt-oss-120b es el reemplazo gratuito recomendado por Groq mismo.
  const apiKey = process.env.GROQ_API_KEY;
  modelo = process.env.GROQ_MODEL || "openai/gpt-oss-120b";
  if (!apiKey) {
    console.error("Falta GROQ_API_KEY en .env (consíguela gratis en https://console.groq.com/keys)");
  }
  client = new OpenAI({ apiKey, baseURL: "https://api.groq.com/openai/v1" });
}

// Como el proveedor de IA es gratuito (sin costo para IAC), tiene límites
// duros de solicitudes/tokens por minuto y por día. Cuando se alcanzan,
// la API responde con error 429. En vez de dejar que eso se vea como un
// error genérico/roto para el comercial, se normaliza aquí en un error con
// `.limiteIA = true` y un mensaje amigable, para que server.js pueda
// responder con un código específico ("limite_diario_ia") que el frontend
// sabe mostrar de forma clara (en vez de invitar a reintentar sin parar).
function normalizarError(e) {
  if (e && e.status === 429) {
    const err = new Error(
      "Se alcanzó el límite gratuito de uso de IA por ahora. Por favor espera unos minutos y vuelve a intentarlo."
    );
    err.limiteIA = true;
    err.causaOriginal = e.message;
    return err;
  }
  return e;
}

async function generarTexto(mensajes, opts = {}) {
  let resp;
  try {
    resp = await client.chat.completions.create({
      model: modelo,
      messages: mensajes,
      temperature: opts.temperature ?? 0.8,
      max_tokens: opts.maxTokens ?? 350,
    });
  } catch (e) {
    throw normalizarError(e);
  }
  store.registrarUsoIA(resp.usage && resp.usage.total_tokens);
  return resp.choices[0].message.content.trim();
}

async function generarJSON(mensajes, opts = {}) {
  let resp;
  try {
    resp = await client.chat.completions.create({
      model: modelo,
      messages: mensajes,
      temperature: opts.temperature ?? 0.4,
      max_tokens: opts.maxTokens ?? 1500,
      response_format: { type: "json_object" },
    });
  } catch (e) {
    throw normalizarError(e);
  }
  store.registrarUsoIA(resp.usage && resp.usage.total_tokens);
  const texto = resp.choices[0].message.content;
  try {
    return JSON.parse(texto);
  } catch (e) {
    // Si el modelo no soporta response_format json_object (poco probable con
    // gpt-4o-mini), intenta extraer el primer bloque {...} del texto.
    const match = texto.match(/\{[\s\S]*\}/);
    if (match) return JSON.parse(match[0]);
    throw new Error("La IA no devolvió un JSON válido: " + texto.slice(0, 200));
  }
}

module.exports = {
  generarTexto,
  generarJSON,
  PROVIDER,
  modelo,
  LIMITES:
    PROVIDER === "groq"
      ? { solicitudesPorDia: 1000, solicitudesPorMinuto: 30, tokensPorDia: 200000, tokensPorMinuto: 8000 }
      : null, // OpenAI/Azure son de pago: no aplican límites gratis fijos
};
