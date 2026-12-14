/**
 * ESTADÍSTICAS DE LA PLATAFORMA
 * =============================
 * Un solo cálculo para el panel actual y para el historial:
 *
 *  1. agregarDiario(): convierte los registros individuales (que se borran a
 *     los 30 días) en conteos por día, métrica y dimensión, sin datos personales.
 *  2. resumir(): suma esos conteos para cualquier período y calcula las tasas
 *     a partir de los conteos (nunca promediando porcentajes diarios).
 *
 * El historial guarda exactamente las filas de agregarDiario(), por lo que el
 * panel actual y el historial siempre calculan igual.
 */
import { chileDateKey } from "./time";
import { MOTIVOS, esMotivo, type Motivo } from "./motivos";
import { ESPECIALIDADES } from "@/data/especialidades";

export interface Fila { fecha: string; metrica: string; dimension: string; valor: number }

export interface RecCrudo {
  creado_en: string; cita_en: string; canal: string; rango: string;
  especialidad?: string | null; anulado_en?: string | null; no_asistira_en?: string | null;
  asistio?: boolean | null; asistio_respondido_en?: string | null; motivo?: string | null; motivo_comentario?: string | null;
  fuente?: string | null; canal_acceso?: string | null; sesion?: string | null; llevar?: string | null;
}
export interface EventoCrudo {
  creado_en: string; tipo: string; sesion?: string | null; canal?: string | null;
  servicio?: string | null; numero?: string | null; necesidad?: string | null; detalle?: string | null;
}
export interface DatosCrudos {
  recordatorios: RecCrudo[];
  eventos: EventoCrudo[];
  consultas: { origen: string; creado_en: string }[];
  visitas: { fuente: string; creado_en: string }[];
  mensajes: { tipo: string; estado: string; enviar_en: string }[];
}

export type Resultado = "asistio" | "aviso" | "no_asistio" | "sin_respuesta";
export const RESULTADOS: Record<Resultado, { label: string; color: string }> = {
  asistio: { label: "Asistió", color: "#1450C8" },
  aviso: { label: "Avisó que no asistiría", color: "#E8A500" },
  no_asistio: { label: "No asistió (sin aviso)", color: "#C4321F" },
  sin_respuesta: { label: "Sin respuesta", color: "#9AA5B8" },
};
export const ORDEN_RESULTADOS: Resultado[] = ["asistio", "aviso", "no_asistio", "sin_respuesta"];

export const CANALES = ["sms", "qr", "sitio-hospital", "otro"] as const;
export type Canal = (typeof CANALES)[number];
export const CANAL_LABEL: Record<Canal, string> = { sms: "Link del SMS", qr: "Código QR", "sitio-hospital": "Sitio web del hospital", otro: "Otros ingresos" };

/** Qué puede hacer el hospital frente a cada causa. */
export const ACCIONES: Record<Motivo, string> = {
  olvido: "Reforzar los avisos del día anterior y del mismo día, y difundir el recordatorio en el SMS de citación.",
  transporte: "Mostrar la guía de transporte y la hora de salida al citar; preferir horarios con más locomoción.",
  laboral: "Ofrecer horas temprano o en la tarde y recordar que se puede pedir un comprobante de asistencia.",
  salud: "Facilitar el aviso por teléfono para liberar la hora y reagendar sin perder el lugar.",
  familiar: "Permitir avisar y reagendar con una llamada corta; ofrecer otra fecha en el mismo llamado.",
  ya_no_necesita: "Confirmar, antes de la cita, si la persona aún necesita la atención (listas de espera largas).",
  cambio_hora: "Avisar al paciente apenas el hospital cambie o suspenda una hora.",
  otro: "Revisar los comentarios para detectar causas nuevas.",
};

/** Mínimo de respuestas para sacar conclusiones y para mostrar un desglose sin protegerlo. */
export const MIN_CONCLUSION = 10;
export const MIN_DESGLOSE = 3;

// ---------------------------------------------------------------------------
// Normalización
// ---------------------------------------------------------------------------
const sinTildes = (x: string) => x.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
const ALIAS: Record<string, string> = {
  laboratorio: "Examen de laboratorio", "toma de muestra": "Examen de laboratorio", "toma-muestra": "Examen de laboratorio",
  "examenes de laboratorio": "Examen de laboratorio", imagenologia: "Imagenología (radiografía, ecografía, escáner)",
  radiografia: "Imagenología (radiografía, ecografía, escáner)", ecografia: "Imagenología (radiografía, ecografía, escáner)",
  dental: "Odontología", traumatologia: "Traumatología", "medicina general": "Medicina general",
};
const CANONICAS = new Map(ESPECIALIDADES.map((e) => [sinTildes(e), e]));

/** "CARDIOLOGIA", " cardiología " y "Cardiologia" cuentan como una sola especialidad. */
export function normalizarEspecialidad(e?: string | null) {
  const t = (e ?? "").replace(/\s+/g, " ").trim();
  if (!t) return "Sin especialidad indicada";
  const k = sinTildes(t);
  if (CANONICAS.has(k)) return CANONICAS.get(k)!;
  if (ALIAS[k]) return ALIAS[k];
  return k.charAt(0).toUpperCase() + k.slice(1); // sin tildes, para que las variantes coincidan
}

export function canalDe(r: Pick<RecCrudo, "canal_acceso" | "fuente">): Canal {
  if (r.canal_acceso && (CANALES as readonly string[]).includes(r.canal_acceso)) return r.canal_acceso as Canal;
  return r.fuente === "sms" ? "sms" : "otro";
}
const canalEv = (c?: string | null): Canal => (c && (CANALES as readonly string[]).includes(c) ? (c as Canal) : "otro");

export function resultado(r: RecCrudo, ahora: Date): Resultado | null {
  if (r.anulado_en && !r.no_asistira_en) return null;     // recordatorio desactivado: resultado desconocido
  if (new Date(r.cita_en) > ahora) return null;             // la cita aún no ocurre
  if (r.no_asistira_en) return "aviso";
  if (r.asistio === true) return "asistio";
  if (r.asistio === false) return "no_asistio";
  return "sin_respuesta";
}

/** Horas de anticipación con que se avisó que no se asistiría. */
export const horasAviso = (r: RecCrudo) => (new Date(r.cita_en).getTime() - new Date(r.no_asistira_en!).getTime()) / 3_600_000;

// ---------------------------------------------------------------------------
// 1. Conteos diarios
// ---------------------------------------------------------------------------
export function agregarDiario(d: DatosCrudos, desde: string, hasta: string, ahora: Date): Fila[] {
  const mapa = new Map<string, Fila>();
  const dentro = (f: string) => f >= desde && f <= hasta;
  const sumar = (fecha: string, metrica: string, dimension: string, n = 1) => {
    if (!dentro(fecha)) return;
    const k = `${fecha}\u0000${metrica}\u0000${dimension}`;
    const f = mapa.get(k);
    if (f) f.valor += n; else mapa.set(k, { fecha, metrica, dimension, valor: n });
  };
  const dia = (iso: string) => chileDateKey(new Date(iso));
  const distintos = new Map<string, Set<string>>();
  const unico = (fecha: string, metrica: string, dimension: string, id: string) => {
    if (!dentro(fecha)) return;
    const k = `${fecha}\u0000${metrica}\u0000${dimension}`;
    const s = distintos.get(k) ?? new Set<string>();
    if (!s.has(id)) { s.add(id); sumar(fecha, metrica, dimension); }
    distintos.set(k, s);
  };

  // Ingresos, inicio de formulario, contactos y opciones de transporte (eventos anónimos)
  const ingresoCanal = new Map<string, Canal>(); // "día|sesión" → canal de ingreso
  let anon = 0;
  for (const e of d.eventos) {
    const f = dia(e.creado_en), c = canalEv(e.canal), sid = e.sesion ?? `sin-sesion-${anon++}`;
    if (e.tipo === "ingreso") { unico(f, "ingresos", c, sid); if (!ingresoCanal.has(`${f}|${sid}`)) ingresoCanal.set(`${f}|${sid}`, c); }
    else if (e.tipo === "formulario_inicio") unico(f, "formularios", c, sid);
    else if (e.tipo === "contacto") {
      sumar(f, "contactos", [e.servicio ?? "Sin servicio", e.numero ?? "", e.necesidad ?? "", c].join("|"));
      unico(f, "contactos_sesiones", c, sid);
    } else if (e.tipo === "transporte_opcion" && e.detalle) sumar(f, "transporte_opcion", e.detalle);
  }

  for (const v of d.visitas) sumar(dia(v.creado_en), "visitas", v.fuente);
  for (const q of d.consultas) sumar(dia(q.creado_en), "transporte", q.origen);
  for (const m of d.mensajes) sumar(dia(m.enviar_en), "mensajes", `${m.tipo}|${m.estado}`);

  for (const r of d.recordatorios) {
    const c = canalDe(r);
    const fc = dia(r.creado_en);
    sumar(fc, "activaciones", c);
    sumar(fc, "medio", r.canal);
    sumar(fc, "rango", r.rango);
    if (r.llevar) sumar(fc, "con_llevar", "");
    // Activación dentro de una sesión que ingresó ese mismo día: misma cohorte para la tasa.
    if (r.sesion && ingresoCanal.has(`${fc}|${r.sesion}`)) unico(fc, "sesiones_activaron", ingresoCanal.get(`${fc}|${r.sesion}`)!, r.sesion);
    if (r.anulado_en) sumar(dia(r.anulado_en), "desactivados", "");

    if (r.no_asistira_en) {
      sumar(dia(r.no_asistira_en), "avisos", horasAviso(r) >= 72 ? "72h" : "menos72h");
      if (esMotivo(r.motivo)) sumar(dia(r.no_asistira_en), "motivos", `${r.motivo}|antes`);
    }
    const res = resultado(r, ahora);
    if (res) {
      const fcita = dia(r.cita_en);
      sumar(fcita, "citas", res);
      sumar(fcita, "citas_canal", `${c}|${res}`);
      sumar(fcita, "especialidad", `${normalizarEspecialidad(r.especialidad)}|${res}`);
      if (res === "no_asistio" && esMotivo(r.motivo)) sumar(dia(r.asistio_respondido_en ?? r.cita_en), "motivos", `${r.motivo}|despues`);
      if ((res === "no_asistio" || res === "aviso") && esMotivo(r.motivo)) sumar(fcita, "motivo_especialidad", `${normalizarEspecialidad(r.especialidad)}|${r.motivo}`);
    }
  }
  return [...mapa.values()].sort((a, b) => a.fecha.localeCompare(b.fecha) || a.metrica.localeCompare(b.metrica) || a.dimension.localeCompare(b.dimension));
}

// ---------------------------------------------------------------------------
// 2. Indicadores de un período
// ---------------------------------------------------------------------------
const tasa = (a: number, b: number) => (b > 0 ? a / b : null);

export function resumir(filas: Fila[]) {
  const total = (m: string, pred: (dim: string) => boolean = () => true) =>
    filas.reduce((s, f) => (f.metrica === m && pred(f.dimension) ? s + f.valor : s), 0);
  const porDim = (m: string, clave: (dim: string) => string = (x) => x) => {
    const acc = new Map<string, number>();
    for (const f of filas) if (f.metrica === m) acc.set(clave(f.dimension), (acc.get(clave(f.dimension)) ?? 0) + f.valor);
    return [...acc.entries()].map(([k, n]) => ({ k, n })).sort((a, b) => b.n - a.n);
  };

  const citas = Object.fromEntries(ORDEN_RESULTADOS.map((r) => [r, total("citas", (d) => d === r)])) as Record<Resultado, number>;
  const citasTotal = ORDEN_RESULTADOS.reduce((s, r) => s + citas[r], 0);
  const respondieron = citas.asistio + citas.no_asistio;
  const encuestables = citasTotal - citas.aviso; // a quienes avisaron antes no se les pregunta después

  const canales = CANALES.map((c) => {
    const ingresos = total("ingresos", (d) => d === c);
    const activaron = total("sesiones_activaron", (d) => d === c);
    return {
      canal: c, label: CANAL_LABEL[c], ingresos,
      formularios: total("formularios", (d) => d === c),
      activaciones: total("activaciones", (d) => d === c),
      sesionesActivaron: activaron,
      tasaActivacion: tasa(activaron, ingresos),
      contactos: total("contactos", (d) => d.split("|")[3] === c),
      citas: total("citas_canal", (d) => d.startsWith(`${c}|`)),
      respondieron: total("citas_canal", (d) => d === `${c}|asistio` || d === `${c}|no_asistio`),
    };
  });

  const motivos = (Object.keys(MOTIVOS) as Motivo[]).map((m) => {
    const antes = total("motivos", (d) => d === `${m}|antes`), despues = total("motivos", (d) => d === `${m}|despues`);
    return { motivo: m, label: MOTIVOS[m], antes, despues, n: antes + despues, accion: ACCIONES[m] };
  }).filter((m) => m.n > 0).sort((a, b) => b.n - a.n);
  const totalMotivos = motivos.reduce((s, m) => s + m.n, 0);

  const esp = new Map<string, Record<Resultado, number>>();
  for (const f of filas) if (f.metrica === "especialidad") {
    const i = f.dimension.lastIndexOf("|");
    const nombre = f.dimension.slice(0, i), res = f.dimension.slice(i + 1) as Resultado;
    const e = esp.get(nombre) ?? { asistio: 0, aviso: 0, no_asistio: 0, sin_respuesta: 0 };
    e[res] = (e[res] ?? 0) + f.valor;
    esp.set(nombre, e);
  }
  const motEsp = new Map<string, Map<string, number>>();
  for (const f of filas) if (f.metrica === "motivo_especialidad") {
    const i = f.dimension.lastIndexOf("|");
    const m = motEsp.get(f.dimension.slice(0, i)) ?? new Map<string, number>();
    m.set(f.dimension.slice(i + 1), (m.get(f.dimension.slice(i + 1)) ?? 0) + f.valor);
    motEsp.set(f.dimension.slice(0, i), m);
  }
  const especialidades = [...esp.entries()].map(([nombre, e]) => {
    const top = [...(motEsp.get(nombre) ?? new Map()).entries()].sort((a, b) => b[1] - a[1])[0];
    return {
      nombre, ...e, citas: e.asistio + e.aviso + e.no_asistio + e.sin_respuesta,
      // Motivo principal sólo con información suficiente (al menos 3 respuestas con ese motivo).
      motivoPrincipal: top && top[1] >= MIN_DESGLOSE && esMotivo(top[0]) ? MOTIVOS[top[0] as Motivo] : null,
    };
  }).sort((a, b) => (b.aviso + b.no_asistio) - (a.aviso + a.no_asistio) || b.citas - a.citas);

  const contactosPorServicio = porDim("contactos", (d) => d.split("|")[0]);
  const contactosPorNumero = porDim("contactos", (d) => { const [s, n] = d.split("|"); return `${n}|${s}`; });
  const contactosPorNecesidad = porDim("contactos", (d) => d.split("|")[2] || "sin_indicar");

  const ingresos = total("ingresos");
  const sesionesActivaron = total("sesiones_activaron");
  return {
    ingresos, visitas: porDim("visitas"),
    formularios: total("formularios"),
    activaciones: total("activaciones"),
    sesionesActivaron,
    tasaActivacion: tasa(sesionesActivaron, ingresos),
    canales,
    citas, citasTotal, respondieron, encuestables,
    tasaAsistenciaInformada: tasa(citas.asistio, respondieron),
    tasaRespuesta: tasa(respondieron, encuestables),
    avisos: { total: total("avisos"), con72: total("avisos", (d) => d === "72h"), menos72: total("avisos", (d) => d === "menos72h") },
    desactivados: total("desactivados"),
    motivos, totalMotivos,
    especialidades,
    contactos: { clics: total("contactos"), sesiones: total("contactos_sesiones"), porServicio: contactosPorServicio, porNumero: contactosPorNumero, porNecesidad: contactosPorNecesidad },
    transporte: { consultas: total("transporte"), porOrigen: porDim("transporte"), opciones: porDim("transporte_opcion") },
    mensajes: porDim("mensajes"),
    medio: porDim("medio"), rango: porDim("rango"), conLlevar: total("con_llevar"),
  };
}
export type Resumen = ReturnType<typeof resumir>;

/** Serie por período (semana o mes) de una métrica, para los gráficos de evolución. */
export function serie(filas: Fila[], metrica: string, agrupar: (fecha: string) => string, dimension?: (d: string) => string | null) {
  const acc = new Map<string, Map<string, number>>();
  for (const f of filas) if (f.metrica === metrica) {
    const g = agrupar(f.fecha), dim = dimension ? dimension(f.dimension) : "";
    if (dim === null) continue;
    const m = acc.get(g) ?? new Map<string, number>();
    m.set(dim, (m.get(dim) ?? 0) + f.valor);
    acc.set(g, m);
  }
  return acc;
}

export const mesDe = (fecha: string) => fecha.slice(0, 7);
export function lunesDe(fecha: string) {
  const [y, m, d] = fecha.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1, d));
  t.setUTCDate(t.getUTCDate() - ((t.getUTCDay() + 6) % 7));
  return t.toISOString().slice(0, 10);
}
export function sumarDias(fecha: string, n: number) {
  const [y, m, d] = fecha.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d + n)).toISOString().slice(0, 10);
}
export function diasEntre(desde: string, hasta: string) {
  const a = Date.UTC(+desde.slice(0, 4), +desde.slice(5, 7) - 1, +desde.slice(8, 10));
  const b = Date.UTC(+hasta.slice(0, 4), +hasta.slice(5, 7) - 1, +hasta.slice(8, 10));
  return Math.round((b - a) / 86_400_000) + 1;
}

/** Desgloses con 1 o 2 registros se muestran como "menos de 3", para no identificar pacientes. */
export const protegido = (n: number) => (n > 0 && n < MIN_DESGLOSE ? "menos de 3" : String(n));

/** Quita de un comentario lo que pueda identificar a alguien (teléfonos, correos, RUT). */
export function limpiarComentario(t: string) {
  return t
    .replace(/[^\s@]+@[^\s@]+/g, "[correo]")
    .replace(/\b\d{1,2}\.?\d{3}\.?\d{3}-?[\dkK]\b/g, "[dato]")
    .replace(/\+?\d[\d\s-]{6,}\d/g, "[número]")
    .slice(0, 220);
}
