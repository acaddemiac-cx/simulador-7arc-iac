require("dotenv").config();
const express = require("express");
const cors = require("cors");
const path = require("path");
const { v4: uuidv4 } = require("uuid");

const store = require("./store");
const ai = require("./ai");
const mailer = require("./mailer");
const { promptTurno, promptEvaluacion, calcularPuntuacionTotal } = require("./prompts");

const app = express();
const PORT = process.env.PORT || 3000;
const ADMIN_PASSWORD = process.env.ADMIN_PASSWORD || "";

app.use(cors({ origin: process.env.CORS_ORIGIN || "*" }));
app.use(express.json({ limit: "1mb" }));

// ---------- Auth muy simple ----------
// No hay un sistema de login completo (correo/contraseña por persona): cada
// vendedor se identifica solo con su nombre, convertido en un id fijo y
// estable (ver store.slugNombre) para que su historial no dependa del
// navegador/dispositivo que use. El acceso de administrador es una
// contraseña compartida (ADMIN_PASSWORD) que Kevin entrega a Nataly, Carlos,
// etc. Para una herramienta interna de entrenamiento esto es razonable; si
// más adelante quieres cuentas reales por persona, esto es lo primero a
// cambiar.

function requiereAdmin(req, res, next) {
  const token = req.headers["x-admin-password"] || "";
  if (!ADMIN_PASSWORD || token !== ADMIN_PASSWORD) {
    return res.status(401).json({ error: "No autorizado" });
  }
  next();
}

// ---------- Usuarios ----------

// El comercial queda identificado por su NOMBRE (convertido a un id fijo,
// p. ej. "Kevin Garzón" -> "kevin-garzon"), no por el id aleatorio que el
// navegador generaba antes. Así, sin importar desde qué computador o
// navegador entre, mientras escriba el mismo nombre su historial de
// llamadas/puntuaciones queda siempre en el mismo lugar y no se pierde.
// Si traía un id anterior (de localStorage, de antes de este cambio, o de
// otro dispositivo) con simulaciones registradas, se fusiona automáticamente
// en el id fijo la primera vez que vuelve a entrar.
app.post("/api/me", (req, res) => {
  let { userId, nombre, email } = req.body || {};
  nombre = (nombre || "").trim();
  if (!nombre) {
    // Todavía no eligió/escribió su nombre: identidad temporal, no se fija nada aún.
    if (!userId) userId = uuidv4();
    return res.json({ id: userId, nombre: "", email: email || "" });
  }
  const idFijo = store.slugNombre(nombre);
  const existente = store.getUsuario(idFijo);
  const usuario = store.fusionarUsuario(userId, idFijo, {
    nombre,
    email: (email !== undefined && email !== "" ? email : (existente && existente.email) || "") || "",
  });
  res.json(usuario);
});

// Lista pública (sin password de admin) de nombres ya registrados, para que
// el selector de "¿quién eres?" muestre siempre la lista fija de comerciales
// en vez de que cada quien tenga que escribir su nombre desde cero (y
// arriesgarse a escribirlo distinto y partir su historial en dos).
app.get("/api/comerciales", (req, res) => {
  const lista = store
    .listUsuarios()
    .filter((u) => u.nombre)
    .map((u) => ({ id: u.id, nombre: u.nombre }))
    .sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  res.json(lista);
});

app.get("/api/roster", requiereAdmin, (req, res) => {
  res.json(store.listUsuarios());
});

// Admin: agregar o editar manualmente un comercial (por ejemplo para
// precargar su correo antes de que entre por primera vez al simulador).
// Queda fijo en la lista con el mismo id (derivado del nombre) que usará
// automáticamente cuando esa persona entre al simulador y escriba su nombre.
app.post("/api/admin/roster", requiereAdmin, (req, res) => {
  let { nombre, email } = req.body || {};
  nombre = (nombre || "").trim();
  if (!nombre) return res.status(400).json({ error: "El nombre es obligatorio" });
  const idFijo = store.slugNombre(nombre);
  const existente = store.getUsuario(idFijo);
  const usuario = store.fusionarUsuario(idFijo, idFijo, {
    nombre,
    email: (email !== undefined ? email : (existente && existente.email) || "") || "",
  });
  res.json(usuario);
});

app.delete("/api/admin/roster/:id", requiereAdmin, (req, res) => {
  store.deleteUsuario(req.params.id);
  res.json({ ok: true });
});

// ---------- Admin: verificación y lista ----------

app.post("/api/admin/login", (req, res) => {
  const { password } = req.body || {};
  if (ADMIN_PASSWORD && password === ADMIN_PASSWORD) {
    return res.json({ ok: true });
  }
  res.status(401).json({ ok: false });
});

// ---------- Catálogo ----------

app.get("/api/productos", (req, res) => {
  res.json(store.listProductos());
});

app.post("/api/productos", requiereAdmin, (req, res) => {
  const { linea, nombre, descripcion } = req.body || {};
  if (!linea || !nombre) return res.status(400).json({ error: "linea y nombre son obligatorios" });
  const nuevo = store.addProducto({ linea, nombre, descripcion: descripcion || "" });
  res.json(nuevo);
});

app.delete("/api/productos/:id", requiereAdmin, (req, res) => {
  store.deleteProducto(req.params.id);
  res.json({ ok: true });
});

// ---------- Simulador (llamada) ----------

app.post("/api/simular/turno", async (req, res) => {
  try {
    const { nivel, escenario, producto, transcripcion, nombreVendedor, generoProspecto, nombreProspecto, tipoCliente } = req.body || {};
    if (!producto || !transcripcion) return res.status(400).json({ error: "Faltan datos" });
    const mensajes = promptTurno({
      nivel: nivel || 2,
      escenario: escenario || "",
      producto,
      transcripcion,
      nombreVendedor: nombreVendedor || "",
      generoProspecto: generoProspecto || "mujer",
      nombreProspecto: nombreProspecto || "",
      catalogo: store.listProductos(),
      tipoCliente: tipoCliente || "no_especificado",
    });
    const texto = await ai.generarTexto(mensajes, { maxTokens: 220 });
    res.json({ texto });
  } catch (e) {
    console.error(e);
    if (e && e.limiteIA) {
      return res.status(503).json({ error: e.message, codigo: "limite_diario_ia" });
    }
    res.status(500).json({ error: "Error generando la respuesta del prospecto" });
  }
});

app.post("/api/simular/evaluar", async (req, res) => {
  try {
    const { userId, nivel, escenario, producto, transcripcion, tipoCliente } = req.body || {};
    if (!userId || !producto || !transcripcion) return res.status(400).json({ error: "Faltan datos" });
    const mensajes = promptEvaluacion({
      nivel: nivel || 2,
      producto,
      escenario: escenario || "",
      transcripcion,
      catalogo: store.listProductos(),
      tipoCliente: tipoCliente || "no_especificado",
    });
    // Se sube el límite de tokens porque el JSON de evaluación ahora incluye
    // también el análisis de venta cruzada al final; con el límite anterior
    // (1600) la respuesta se cortaba antes de llegar a ese campo.
    const data = await ai.generarJSON(mensajes, { maxTokens: 2400 });
    // La puntuación total ponderada se recalcula aquí siempre (no se confía
    // en el número que devuelve la IA), para garantizar que el total sea
    // realmente sobre 100 y no, por ejemplo, la suma simple de las 7
    // calificaciones de 0 a 10 (que daría máximo 70).
    data.puntuacionTotal = calcularPuntuacionTotal(data.arc);

    const registro = store.addSimulacion(userId, {
      fecha: Date.now(),
      nivel: nivel || 2,
      producto,
      escenario: escenario || "",
      puntuacionTotal: data.puntuacionTotal || 0,
      arc: data.arc || {},
      areaMejora: data.areaMejora || "",
    });

    res.json({ evaluacion: data, registro });

    // Felicitación automática por correo (no bloquea la respuesta al vendedor).
    const usuario = store.getUsuario(userId);
    if (usuario) {
      mailer
        .notificarSiAplica({
          nombre: usuario.nombre || "equipo comercial",
          email: usuario.email || "",
          puntuacionTotal: data.puntuacionTotal || 0,
          producto,
          areaMejora: data.areaMejora || "",
        })
        .catch((e) => console.error("[mailer] fallo inesperado:", e));
    }
  } catch (e) {
    console.error(e);
    if (e && e.limiteIA) {
      return res.status(503).json({ error: e.message, codigo: "limite_diario_ia" });
    }
    res.status(500).json({ error: "Error generando la evaluación" });
  }
});

app.get("/api/simulaciones/:userId", (req, res) => {
  res.json(store.listSimulacionesDe(req.params.userId));
});

app.get("/api/equipo", requiereAdmin, (req, res) => {
  const usuarios = store.listUsuarios();
  const todas = store.listSimulacionesTodas();
  const out = usuarios.map((u) => {
    const sims = todas[u.id] || [];
    const n = sims.length;
    const avg = n ? Math.round(sims.reduce((a, b) => a + (b.puntuacionTotal || 0), 0) / n) : 0;
    return { id: u.id, nombre: u.nombre || "(sin nombre)", n, avg, ultimo: n ? sims[0] : null };
  });
  out.sort((a, b) => b.avg - a.avg);
  res.json(out);
});

// ---------- Uso gratuito (panel informativo) ----------
// No cobra nada ni expone secretos: solo informa cuánto del límite gratuito
// de la IA se ha usado hoy, para que el equipo sepa si se está acercando al
// tope del plan gratis de Groq. Render no expone un endpoint público con las
// horas gratis consumidas, así que esa parte se muestra como información fija.
app.get("/api/uso", (req, res) => {
  const uso = store.obtenerUsoIA();
  res.json({
    ia: {
      proveedor: ai.PROVIDER,
      modelo: ai.modelo,
      esGratis: ai.PROVIDER === "groq",
      solicitudesHoy: uso.solicitudes,
      tokensHoy: uso.tokens,
      limites: ai.LIMITES,
    },
    hosting: {
      proveedor: "Render",
      plan: "Free",
      ramMB: 512,
      cpu: "0.1",
      horasGratisPorMes: 750,
      seDuermeTrasMinutos: 15,
    },
  });
});

// ---------- Frontend estático ----------
const FRONTEND_DIR = path.join(__dirname, "..", "frontend");
app.use(express.static(FRONTEND_DIR));
app.get("*", (req, res) => {
  if (req.path.startsWith("/api/")) return res.status(404).json({ error: "No encontrado" });
  res.sendFile(path.join(FRONTEND_DIR, "index.html"));
});

app.listen(PORT, () => {
  console.log(`Simulador 7 ARC backend escuchando en http://localhost:${PORT}`);
  console.log(`Proveedor de IA: ${ai.PROVIDER} · modelo: ${ai.modelo}`);
  if (!ADMIN_PASSWORD) console.warn("ADVERTENCIA: ADMIN_PASSWORD no está configurada en .env — nadie podrá entrar como admin.");
});
