/**
 * Excel de estadísticas del panel (.xlsx), con los mismos cálculos que se ven en pantalla.
 * Sólo conteos y porcentajes: sin nombres, contactos, direcciones ni comentarios.
 * El hospital puede guardar un archivo por mes para comparar en el tiempo.
 */
import ExcelJS from "exceljs";
import { CANAL_LABEL, CANALES, ORDEN_RESULTADOS, RESULTADOS, MIN_CONCLUSION, sumarDias, type Fila, type Resumen } from "./estadisticas";
import { ORIGENES } from "@/data/transporte";
import { formatoTelefono } from "@/data/contactos";

const AZUL = "FF1450C8", AZUL_OSCURO = "FF0B2A66", SOL = "FFFFC233", SOL_SUAVE = "FFFFF4D4", GRIS = "FF46526B";
const SECTOR: Record<string, string> = { direccion: "Dirección escrita (no se guarda)", ...Object.fromEntries(ORIGENES.map((o) => [o.id, o.nombre])) };
const OPCION: Record<string, string> = { google_maps: "Ruta en Google Maps", google_maps_ubicacion: "Google Maps desde la ubicación actual", moovit: "Moovit", ubicate: "Colectivos en vivo (Ubícate)", uber: "Uber" };
const NECESIDAD: Record<string, string> = { cancelar: "Cancelar su hora", cambiar: "Cambiar su hora", consultar: "Consultar", sin_indicar: "No indicó" };
const TIPO: Record<string, string> = { confirmacion: "Confirmación", cuatro_dias: "Aviso 4 días antes", dos_dias: "Aviso 2 días antes", un_dia: "Aviso 1 día antes", mismo_dia: "Aviso del mismo día", post_cita: "Encuesta ¿pudo asistir?" };
const ESTADOS: [string, string, string][] = [
  ["enviado", "Enviado", "Entregado al servicio de correo o mensajería (envío real)."],
  ["simulado", "Simulado", "Generado en modo de prueba: no se envió a nadie."],
  ["fallido", "Falló", "El servicio de envío lo rechazó."],
  ["omitido", "Omitido", "No se envió porque ya no correspondía (recordatorio desactivado, aviso de no asistencia o cita pasada)."],
  ["pendiente", "Pendiente", "Programado para enviarse más adelante."],
];
const RANGO: Record<string, string> = { manana: "Mañana (9:00 a 12:00)", tarde: "Tarde (15:00 a 18:00)", noche: "Noche (19:00 a 21:00)" };
const MEDIO: Record<string, string> = { email: "Correo", whatsapp: "WhatsApp", sms: "SMS" };

const fecha = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}-${m}-${y}`; };
const tasa = (a: number, b: number) => (b > 0 ? a / b : null);
type Celda = string | number | null;
interface Columna { nombre: string; ancho?: number; formato?: "pct" | "entero" | "texto" }

export interface DatosExcel { r: Resumen; filas: Fila[]; desde: string; hasta: string; dias: number; ejemplo: boolean; generado: Date }

export async function crearExcel(d: DatosExcel): Promise<Buffer> {
  const wb = new ExcelJS.Workbook();
  wb.creator = "Panel del Hospital San Pablo de Coquimbo";
  wb.created = d.generado;
  const { r } = d;
  const descargado = d.generado.toLocaleString("es-CL", { timeZone: "America/Santiago", dateStyle: "long", timeStyle: "short" });
  let nTabla = 0;

  /** Hoja con título, período, fecha de descarga y (si corresponde) aviso de datos de ejemplo. */
  function hoja(nombre: string, titulo: string) {
    const ws = wb.addWorksheet(nombre, { views: [{ state: "frozen", ySplit: 3, showGridLines: false }] });
    ws.getCell("A1").value = titulo;
    ws.getCell("A1").font = { bold: true, size: 16, color: { argb: AZUL_OSCURO } };
    ws.getCell("A2").value = `Período: ${fecha(d.desde)} al ${fecha(d.hasta)} (últimos ${d.dias} días). Descargado: ${descargado}.`;
    ws.getCell("A2").font = { color: { argb: GRIS } };
    if (d.ejemplo) {
      ws.getCell("A3").value = "DATOS DE EJEMPLO: no son pacientes reales.";
      ws.getCell("A3").font = { bold: true };
      ws.getCell("A3").fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOL } };
    }
    return { ws, fila: 5 };
  }

  /** Tabla con encabezados, filtros y formato (cada tabla es filtrable y ordenable en Excel). */
  function tabla(h: { ws: ExcelJS.Worksheet; fila: number }, titulo: string, columnas: Columna[], filas: Celda[][], nota?: string) {
    const { ws } = h;
    ws.getCell(h.fila, 1).value = titulo;
    ws.getCell(h.fila, 1).font = { bold: true, size: 12, color: { argb: AZUL } };
    h.fila += 1;
    const datos = filas.length ? filas : [columnas.map((_, i) => (i === 0 ? "Sin registros en el período" : null))];
    ws.addTable({
      name: `T${++nTabla}`, ref: ws.getCell(h.fila, 1).address, headerRow: true, totalsRow: false,
      style: { theme: "TableStyleMedium2", showRowStripes: true },
      columns: columnas.map((c) => ({ name: c.nombre, filterButton: true })),
      rows: datos,
    });
    columnas.forEach((c, i) => {
      const col = ws.getColumn(i + 1);
      col.width = Math.max(col.width ?? 10, c.ancho ?? (i === 0 ? 34 : 16));
      for (let k = 0; k < datos.length; k++) {
        const cell = ws.getCell(h.fila + 1 + k, i + 1);
        if (c.formato === "pct") cell.numFmt = "0.0%";
        if (c.formato === "entero") cell.numFmt = "0";
        cell.alignment = { vertical: "top", wrapText: c.formato === "texto" };
      }
      const enc = ws.getCell(h.fila, i + 1);
      enc.fill = { type: "pattern", pattern: "solid", fgColor: { argb: AZUL_OSCURO } };
      enc.font = { bold: true, color: { argb: "FFFFFFFF" } };
      enc.alignment = { vertical: "middle", wrapText: true };
    });
    h.fila += datos.length + 1;
    if (nota) { nota_(h, nota); }
    h.fila += 1;
  }
  function nota_(h: { ws: ExcelJS.Worksheet; fila: number }, texto: string, destacada = false) {
    const c = h.ws.getCell(h.fila, 1);
    c.value = texto;
    c.font = { italic: !destacada, color: { argb: GRIS } };
    if (destacada) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: SOL_SUAVE } };
    h.fila += 1;
  }

  const dias: string[] = [];
  for (let f = d.desde; f <= d.hasta; f = sumarDias(f, 1)) dias.push(f);
  const diario = (metrica: string, pred: (dim: string) => boolean = () => true) =>
    dias.map((f) => d.filas.filter((x) => x.fecha === f && x.metrica === metrica && pred(x.dimension)).reduce((s, x) => s + x.valor, 0));

  // 1. Resumen general
  {
    const h = hoja("1. Resumen general", "Resumen general");
    const c = r.citas;
    tabla(h, "Indicadores del período", [
      { nombre: "Indicador" }, { nombre: "Cantidad", formato: "entero" }, { nombre: "Denominador", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }, { nombre: "Cómo se calcula", ancho: 60, formato: "texto" },
    ], [
      ["Ingresos a la plataforma", r.ingresos, null, null, "Visitas distintas (sesiones anónimas de 12 horas)."],
      ["Recordatorios activados", r.activaciones, null, null, "Recordatorios creados en el período."],
      ["Tasa de activación", r.sesionesActivaron, r.ingresos, tasa(r.sesionesActivaron, r.ingresos), "Visitas que activaron un recordatorio en la misma visita, sobre el total de visitas."],
      ["Avisos anticipados de no asistencia", r.avisos.total, null, null, "Avisos registrados en la plataforma en el período (no equivalen a cancelaciones del hospital)."],
      ["Avisos con al menos 72 horas de anticipación", r.avisos.con72, r.avisos.total, tasa(r.avisos.con72, r.avisos.total), "Sobre el total de avisos registrados."],
      ["Intentos de contacto", r.contactos.clics, null, null, `Clics en botones «Llamar» (${r.contactos.sesiones} visitas distintas). No indica llamadas realizadas.`],
      ["Citas transcurridas", r.citasTotal, null, null, "Citas ya ocurridas de personas con recordatorio."],
      ...ORDEN_RESULTADOS.map((k) => [RESULTADOS[k].label, c[k], r.citasTotal, tasa(c[k], r.citasTotal), "Sobre las citas transcurridas."] as Celda[]),
      ["Tasa de respuesta a la encuesta", r.respondieron, r.encuestables, r.tasaRespuesta, "Respondieron si asistieron, sobre citas sin aviso previo."],
      ["Consultas sobre cómo llegar", sectores(r).reduce((s, x) => s + x.n, 0), null, null, "Búsquedas de ruta por sector o dirección."],
    ]);
    nota_(h, "Las citas sin respuesta no se cuentan como asistencias ni como inasistencias.");
    nota_(h, "Los resultados corresponden sólo a personas que usaron la plataforma; no representan a todos los pacientes del hospital.");
    if (r.respondieron < MIN_CONCLUSION) nota_(h, `Advertencia: hay ${r.respondieron} respuestas a la encuesta; no alcanzan para sacar conclusiones.`, true);
    nota_(h, "Los registros de la plataforma se conservan 30 días. Guarde este archivo para comparar períodos.");
  }

  // 2. Utilización y canales
  {
    const h = hoja("2. Utilización y canales", "Utilización y canales de acceso");
    tabla(h, "Comparación por canal de acceso", [
      { nombre: "Canal" }, { nombre: "Ingresos", formato: "entero" }, { nombre: "Iniciaron formulario", formato: "entero" }, { nombre: "Activaron en la misma visita", formato: "entero" },
      { nombre: "Tasa de activación", formato: "pct" }, { nombre: "Recordatorios activados", formato: "entero" }, { nombre: "Intentos de contacto", formato: "entero" },
    ], r.canales.map((c) => [c.label, c.ingresos, c.formularios, c.sesionesActivaron, c.tasaActivacion, c.activaciones, c.contactos]),
    "Tasa de activación = activaron en la misma visita / ingresos del canal.");
    tabla(h, "Conteos diarios", [
      { nombre: "Fecha", ancho: 14 }, ...CANALES.map((c) => ({ nombre: `Ingresos: ${CANAL_LABEL[c]}`, formato: "entero" as const })), { nombre: "Ingresos totales", formato: "entero" },
      { nombre: "Iniciaron formulario", formato: "entero" }, { nombre: "Recordatorios activados", formato: "entero" }, { nombre: "Activaron en la misma visita", formato: "entero" },
    ], dias.map((f, i) => {
      const porCanal = CANALES.map((c) => diario("ingresos", (x) => x === c)[i]);
      return [fecha(f), ...porCanal, porCanal.reduce((a, b) => a + b, 0), diario("formularios")[i], diario("activaciones")[i], diario("sesiones_activaron")[i]];
    }));
  }

  // 3. Asistencia y especialidades
  {
    const h = hoja("3. Asistencia y especialidad", "Asistencia y especialidades");
    tabla(h, "Resultado de las citas transcurridas", [{ nombre: "Resultado" }, { nombre: "Citas", formato: "entero" }, { nombre: "Total de citas", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      ORDEN_RESULTADOS.map((k) => [RESULTADOS[k].label, r.citas[k], r.citasTotal, tasa(r.citas[k], r.citasTotal)]),
      `Tasa de respuesta: ${r.respondieron} de ${r.encuestables} citas sin aviso previo. Asistencia entre quienes respondieron: ${r.citas.asistio} de ${r.respondieron}.`);
    tabla(h, "Por especialidad", [
      { nombre: "Especialidad" }, { nombre: "Citas", formato: "entero" }, { nombre: "Asistió", formato: "entero" }, { nombre: "Avisó", formato: "entero" },
      { nombre: "No asistió", formato: "entero" }, { nombre: "Sin respuesta", formato: "entero" }, { nombre: "Motivo principal", ancho: 32 },
    ], r.especialidades.map((e) => [e.nombre, e.citas, e.asistio, e.aviso, e.no_asistio, e.sin_respuesta, e.motivoPrincipal ?? "Información insuficiente"]),
    "Nombres unificados (mayúsculas, tildes y espacios). El motivo principal se indica con al menos 3 respuestas.");
    tabla(h, "Conteos diarios (según la fecha de la cita)", [{ nombre: "Fecha", ancho: 14 }, ...ORDEN_RESULTADOS.map((k) => ({ nombre: RESULTADOS[k].label, formato: "entero" as const })), { nombre: "Total", formato: "entero" }],
      dias.map((f, i) => { const v = ORDEN_RESULTADOS.map((k) => diario("citas", (x) => x === k)[i]); return [fecha(f), ...v, v.reduce((a, b) => a + b, 0)]; }));
  }

  // 4. Motivos
  {
    const h = hoja("4. Motivos", "Motivos de inasistencia");
    tabla(h, "Motivos informados, de mayor a menor", [
      { nombre: "Motivo" }, { nombre: "Respuestas", formato: "entero" }, { nombre: "Total de respuestas", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" },
      { nombre: "Antes de la cita", formato: "entero" }, { nombre: "Después de la cita", formato: "entero" }, { nombre: "Posible acción de mejora", ancho: 70, formato: "texto" },
    ], r.motivos.map((m) => [m.label, m.n, r.totalMotivos, tasa(m.n, r.totalMotivos), m.antes, m.despues, m.accion]));
    if (r.totalMotivos < MIN_CONCLUSION) nota_(h, `Advertencia: hay ${r.totalMotivos} respuestas con motivo; no es posible establecer tendencias.`, true);
  }

  // 5. Contactos
  {
    const h = hoja("5. Contactos", "Intentos de contacto");
    nota_(h, "Se registran clics en los botones «Llamar»; no se sabe si la llamada se realizó, fue contestada o se resolvió.", true);
    h.fila += 1;
    tabla(h, "Por servicio y número", [{ nombre: "Servicio" }, { nombre: "Número", ancho: 16 }, { nombre: "Intentos", formato: "entero" }, { nombre: "Total de intentos", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      r.contactos.porNumero.map((x) => { const [n, s] = x.k.split("|"); return [s, formatoTelefono(n), x.n, r.contactos.clics, tasa(x.n, r.contactos.clics)]; }),
      `Visitas distintas que intentaron llamar: ${r.contactos.sesiones}.`);
    tabla(h, "Motivo de contacto (cuando se indicó)", [{ nombre: "Motivo" }, { nombre: "Intentos", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      r.contactos.porNecesidad.map((x) => [NECESIDAD[x.k] ?? x.k, x.n, tasa(x.n, r.contactos.clics)]));
    tabla(h, "Por canal de acceso", [{ nombre: "Canal" }, { nombre: "Intentos", formato: "entero" }], r.canales.map((c) => [c.label, c.contactos]));
    tabla(h, "Conteos diarios", [{ nombre: "Fecha", ancho: 14 }, { nombre: "Intentos de contacto", formato: "entero" }, { nombre: "Visitas distintas", formato: "entero" }],
      dias.map((f, i) => [fecha(f), diario("contactos")[i], diario("contactos_sesiones")[i]]));
  }

  // 6. Transporte
  {
    const h = hoja("6. Transporte", "Orientación y transporte");
    const sec = sectores(r), total = sec.reduce((s, x) => s + x.n, 0);
    const ops = r.transporte.opciones.filter((o) => !o.k.startsWith("sector:") && o.k !== "direccion");
    const totalOps = ops.reduce((s, o) => s + o.n, 0);
    tabla(h, "Sectores de origen consultados", [{ nombre: "Sector" }, { nombre: "Consultas", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      sec.map((x) => [x.label, x.n, tasa(x.n, total)]), "No se guardan direcciones particulares: sólo el sector o que se buscó una dirección.");
    tabla(h, "Opciones de orientación usadas", [{ nombre: "Opción" }, { nombre: "Usos", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      ops.map((o) => [OPCION[o.k] ?? o.k, o.n, tasa(o.n, totalOps)]));
    tabla(h, "Conteos diarios", [{ nombre: "Fecha", ancho: 14 }, { nombre: "Consultas sobre cómo llegar", formato: "entero" }],
      dias.map((f, i) => [fecha(f), diario("transporte")[i] + diario("transporte_opcion", (x) => x.startsWith("sector:") || x === "direccion")[i]]));
  }

  // 7. Funcionamiento
  {
    const h = hoja("7. Funcionamiento", "Funcionamiento de los recordatorios");
    tabla(h, "Avisos por tipo y estado", [{ nombre: "Tipo de aviso" }, ...ESTADOS.map(([, l]) => ({ nombre: l, formato: "entero" as const })), { nombre: "Total", formato: "entero" }],
      Object.keys(TIPO).map((t) => { const v = ESTADOS.map(([e]) => r.mensajes.find((m) => m.k === `${t}|${e}`)?.n ?? 0); return [TIPO[t], ...v, v.reduce((a, b) => a + b, 0)]; }));
    tabla(h, "Qué significa cada estado", [{ nombre: "Estado", ancho: 16 }, { nombre: "Significado", ancho: 80, formato: "texto" }], ESTADOS.map(([, l, s]) => [l, s]));
    tabla(h, "Horario preferido para recibir avisos", [{ nombre: "Horario" }, { nombre: "Recordatorios", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      r.rango.map((x) => [RANGO[x.k] ?? x.k, x.n, tasa(x.n, r.activaciones)]));
    tabla(h, "Medio de envío elegido", [{ nombre: "Medio" }, { nombre: "Recordatorios", formato: "entero" }, { nombre: "Porcentaje", formato: "pct" }],
      r.medio.map((x) => [MEDIO[x.k] ?? x.k, x.n, tasa(x.n, r.activaciones)]));
  }

  return Buffer.from(await wb.xlsx.writeBuffer());
}

function sectores(r: Resumen) {
  const m = new Map<string, number>();
  for (const o of r.transporte.porOrigen) m.set(o.k, (m.get(o.k) ?? 0) + o.n);
  for (const o of r.transporte.opciones) {
    if (o.k.startsWith("sector:")) m.set(o.k.slice(7), (m.get(o.k.slice(7)) ?? 0) + o.n);
    if (o.k === "direccion") m.set("direccion", (m.get("direccion") ?? 0) + o.n);
  }
  return [...m.entries()].map(([k, n]) => ({ label: SECTOR[k] ?? k, n })).sort((a, b) => b.n - a.n);
}
