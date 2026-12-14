import { db } from "@/lib/supabase";
import { traerCrudos, traerHistorial } from "@/lib/consolidacion";
import { agregarDiario, resumir, sumarDias, mesDe, protegido, RESULTADOS, ORDEN_RESULTADOS, MIN_DESGLOSE, type Fila } from "@/lib/estadisticas";
import { chileDateKey, fromChileLocal } from "@/lib/time";
import { formatoTelefono } from "@/data/contactos";
import { sesionValida } from "../comun";
import { filasComparacion } from "../VistaHistorial";

export const dynamic = "force-dynamic";

const fecha = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);
const pct = (v: number | null) => (v === null ? "" : (Math.round(v * 1000) / 10).toString().replace(".", ","));

/**
 * Descargas para Excel (CSV separado por punto y coma). Sólo estadísticas:
 * nunca nombres, correos, teléfonos de pacientes, direcciones ni comentarios.
 * Respetan el período elegido en el panel.
 */
export async function GET(req: Request) {
  if (!(await sesionValida())) return new Response("No autorizado", { status: 401 });
  const u = new URL(req.url).searchParams;
  const tipo = u.get("tipo") ?? "indicadores";
  const historial = u.get("vista") === "historial";
  const hoy = chileDateKey(new Date());

  let desde: string, hasta: string, filas: Fila[], anterior: Fila[] = [];
  if (historial) {
    desde = fecha(u.get("desde")) ?? sumarDias(hoy, -89);
    hasta = fecha(u.get("hasta")) ?? hoy;
    if (desde > hasta) [desde, hasta] = [hasta, desde];
    const largo = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
    const h = await traerHistorial(db(), sumarDias(desde, -largo), hasta);
    filas = h.filas.filter((f) => f.fecha >= desde);
    anterior = h.filas.filter((f) => f.fecha < desde);
  } else {
    const dias = u.get("dias") === "7" ? 7 : 30;
    hasta = hoy; desde = sumarDias(hoy, -(dias - 1));
    const { datos } = await traerCrudos(db(), fromChileLocal(desde).toISOString());
    filas = agregarDiario(datos, desde, hasta, new Date());
  }
  const r = resumir(filas);
  // En el historial, los desgloses con 1 o 2 registros se protegen.
  const v = (n: number) => (historial ? protegido(n) : String(n));

  let tabla: (string | number)[][];
  switch (tipo) {
    case "canales":
      tabla = [["Canal", "Visitas (sesiones)", "Iniciaron formulario", "Activaron en la misma visita", "Tasa de activación (%)", "Recordatorios activados", "Intentos de contacto", "Citas transcurridas", "Respondieron encuesta"],
        ...r.canales.map((c) => [c.label, c.ingresos, c.formularios, c.sesionesActivaron, pct(c.tasaActivacion), c.activaciones, c.contactos, c.citas, c.respondieron])];
      break;
    case "motivos":
      tabla = [["Motivo", "Respuestas", "Porcentaje (%)", "Antes de la cita", "Después de la cita", "Acción sugerida"],
        ...r.motivos.map((m) => [m.label, v(m.n), historial && m.n < MIN_DESGLOSE ? "" : pct(r.totalMotivos ? m.n / r.totalMotivos : null), v(m.antes), v(m.despues), m.accion])];
      break;
    case "especialidad":
      tabla = [["Especialidad", "Citas registradas", "Asistencias reportadas", "Avisos anticipados", "Inasistencias reportadas", "Sin respuesta", "Motivo principal"],
        ...r.especialidades.map((e) => [e.nombre, v(e.citas), v(e.asistio), v(e.aviso), v(e.no_asistio), v(e.sin_respuesta), e.motivoPrincipal ?? "Información insuficiente"])];
      break;
    case "contactos":
      tabla = [["Servicio", "Número", "Intentos de contacto"],
        ...r.contactos.porNumero.map((x) => { const [n, s] = x.k.split("|"); return [s, formatoTelefono(n), x.n]; }),
        [], ["Motivo de contacto", "", "Intentos"], ...r.contactos.porNecesidad.map((x) => [x.k === "sin_indicar" ? "No indicado" : x.k, "", x.n]),
        [], ["Nota: se registran clics en los botones de llamada; no se sabe si la llamada se realizó, fue contestada o se resolvió."]];
      break;
    case "comparacion":
      tabla = [["Indicador", `Período ${desde} a ${hasta}`, "Período anterior", "Diferencia"],
        ...filasComparacion(r, resumir(anterior)).map((f) => f.pct
          ? [f.k, pct(f.a), pct(f.b), f.a === null || f.b === null ? "" : `${Math.round(((f.a as number) - (f.b as number)) * 100)} puntos`]
          : [f.k, f.a ?? 0, f.b ?? 0, (f.a as number) - (f.b as number)])];
      break;
    case "mensual": {
      const meses = [...new Set(filas.map((f) => mesDe(f.fecha)))].sort();
      tabla = [["Mes", "Ingresos", "Activados", "Tasa de activación (%)", "Citas", ...ORDEN_RESULTADOS.map((k) => RESULTADOS[k].label), "Avisos con 72 h o más", "Intentos de contacto"],
        ...meses.map((m) => { const x = resumir(filas.filter((f) => mesDe(f.fecha) === m)); return [m, x.ingresos, x.activaciones, pct(x.tasaActivacion), x.citasTotal, ...ORDEN_RESULTADOS.map((k) => x.citas[k]), x.avisos.con72, x.contactos.clics]; })];
      break;
    }
    case "diario":
      tabla = [["Fecha", "Métrica", "Detalle", "Valor"],
        ...filas.map((f) => [f.fecha, f.metrica, f.dimension, historial && /^(motivos|especialidad|motivo_especialidad)$/.test(f.metrica) ? protegido(f.valor) : f.valor])];
      break;
    default:
      tabla = [["Indicador", "Valor", "Detalle"],
        ["Período", `${desde} a ${hasta}`, historial ? "historial estadístico" : "registros actuales"],
        ["Ingresos a la plataforma", r.ingresos, "visitas distintas (sesiones)"],
        ["Recordatorios activados", r.activaciones, ""],
        ["Tasa de activación (%)", pct(r.tasaActivacion), `${r.sesionesActivaron} de ${r.ingresos} visitas`],
        ["Citas transcurridas", r.citasTotal, ""],
        ...ORDEN_RESULTADOS.map((k) => [RESULTADOS[k].label, r.citas[k], ""]),
        ["Avisos anticipados de no asistencia", r.avisos.total, `${r.avisos.con72} con 72 horas o más`],
        ["Inasistencias reportadas sin aviso", r.citas.no_asistio, ""],
        ["Tasa de respuesta a la encuesta (%)", pct(r.tasaRespuesta), `${r.respondieron} de ${r.encuestables}`],
        ["Asistencia entre quienes respondieron (%)", pct(r.tasaAsistenciaInformada), `denominador: ${r.respondieron} respuestas`],
        ["Intentos de contacto", r.contactos.clics, `${r.contactos.sesiones} visitas distintas`],
        [], ["Los resultados corresponden sólo a personas que usaron la plataforma y respondieron; no representan a todos los pacientes del hospital."]];
  }
  const celda = (x: unknown) => {
    if (typeof x === "number") return String(x);
    const t = String(x ?? "").replace(/[\r\n]+/g, " ");
    return /[";]/.test(t) || /^[=+\-@]/.test(t) ? `"${t.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"` : t;
  };
  const csv = "﻿" + tabla.map((l) => l.map(celda).join(";")).join("\r\n");
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="${tipo}-${historial ? "historial" : "actual"}-${desde}-a-${hasta}.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
