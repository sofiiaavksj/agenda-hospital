/**
 * DATOS DE EJEMPLO para presentar el panel antes de tener uso real.
 * Se generan en memoria cada vez: nunca se guardan ni se mezclan con los datos reales.
 * Los motivos siguen las proporciones de la encuesta del proyecto (n = 57).
 */
import type { DatosCrudos, RecCrudo, EventoCrudo } from "./estadisticas";
import type { Motivo } from "./motivos";
import { CONTACTOS_BASE } from "@/data/contactos";

export function datosEjemplo(ahora: Date, dias = 240): DatosCrudos {
  let semilla = 20261214;
  const azar = () => ((semilla = (semilla * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const elegir = <T,>(pares: [T, number][]) => {
    const total = pares.reduce((s, p) => s + p[1], 0);
    let r = azar() * total;
    for (const [v, w] of pares) if ((r -= w) <= 0) return v;
    return pares[pares.length - 1][0];
  };
  const especialidades: [string, number][] = [["Medicina interna", 5], ["Traumatología", 4], ["Oftalmología", 4], ["Cardiología", 3], ["Ginecología", 3], ["Pediatría", 3], ["LABORATORIO", 2], ["Examen de laboratorio", 2], ["Dermatologia", 2]];
  const cicloNoFue: Motivo[] = ["olvido", "familiar", "olvido", "laboral", "olvido", "familiar", "transporte", "olvido", "ya_no_necesita", "familiar",
    "olvido", "laboral", "olvido", "familiar", "transporte", "olvido", "salud", "laboral", "ya_no_necesita", "olvido"];
  const cicloAviso: Motivo[] = ["laboral", "salud", "familiar", "transporte", "ya_no_necesita", "cambio_hora", "laboral", "otro", "salud", "transporte"];
  let iNoFue = 0, iAviso = 0, nSesion = 0;
  const comentarios: Partial<Record<Motivo, string[]>> = {
    olvido: ["Pedí la hora hace meses y se me pasó.", "Creí que era la otra semana."],
    transporte: ["No pasó la micro y llegué tarde.", "Vivo en la parte alta y no tenía cómo bajar."],
    laboral: ["No me dieron permiso en el trabajo."],
    familiar: ["Tuve que cuidar a mi mamá."],
  };
  const admin = CONTACTOS_BASE.filter((c) => c.categoria === "administrativo");
  const sectores = ["coquimbo-centro", "parte-alta", "san-juan", "sindempart", "tierras-blancas", "el-llano", "la-serena-centro", "direccion"];

  const recordatorios: RecCrudo[] = [], eventos: EventoCrudo[] = [], consultas: DatosCrudos["consultas"] = [], mensajes: DatosCrudos["mensajes"] = [];
  for (let d = dias; d >= 0; d--) {
    const diaBase = ahora.getTime() - d * 86_400_000;
    const crecimiento = Math.min(1, 0.35 + (dias - d) / dias); // el uso crece con la difusión
    const porCanal: [string, number][] = [["sms", Math.round(14 * crecimiento + azar() * 4)], ["qr", Math.round(6 * crecimiento + azar() * 3)], ["otro", Math.round(3 + azar() * 3)]];
    for (const [canal, n] of porCanal) {
      for (let i = 0; i < n; i++) {
        const t = new Date(diaBase - azar() * 10 * 3_600_000);
        if (t > ahora) continue;
        const sesion = `ejemplo-${(nSesion++).toString(16).padStart(8, "0")}-0000`;
        eventos.push({ creado_en: t.toISOString(), tipo: "ingreso", sesion, canal });
        const pInicio = canal === "sms" ? 0.75 : canal === "qr" ? 0.55 : 0.4;
        const pActiva = canal === "sms" ? 0.72 : canal === "qr" ? 0.5 : 0.45;
        if (azar() < pInicio) {
          eventos.push({ creado_en: t.toISOString(), tipo: "formulario_inicio", sesion, canal });
          if (azar() < pActiva) {
            const creado = new Date(t.getTime() + 4 * 60_000);
            const cita = new Date(creado.getTime() + (2 + azar() * 24) * 86_400_000);
            cita.setUTCHours(11 + Math.floor(azar() * 8), azar() < 0.5 ? 0 : 30, 0, 0);
            const pasada = cita <= ahora;
            const tipo = elegir<"asistio" | "no_asistio" | "aviso" | "sin">(pasada
              ? [["asistio", 62], ["no_asistio", 14], ["aviso", 9], ["sin", 15]]
              : [["sin", 96], ["aviso", 4]]);
            const motivo = tipo === "no_asistio" ? cicloNoFue[iNoFue++ % cicloNoFue.length] : tipo === "aviso" ? cicloAviso[iAviso++ % cicloAviso.length] : null;
            const lista = motivo ? comentarios[motivo] : undefined;
            const aviso = tipo === "aviso" ? new Date(cita.getTime() - (azar() < 0.55 ? 4 : 1.5) * 86_400_000) : null;
            recordatorios.push({
              creado_en: creado.toISOString(), cita_en: cita.toISOString(), canal: "email",
              rango: elegir([["manana", 40], ["tarde", 35], ["noche", 25]]), especialidad: elegir(especialidades),
              anulado_en: azar() < 0.03 ? creado.toISOString() : null,
              no_asistira_en: aviso && aviso < ahora ? aviso.toISOString() : null,
              asistio: tipo === "asistio" ? true : tipo === "no_asistio" ? false : null,
              asistio_respondido_en: tipo === "asistio" || tipo === "no_asistio" ? new Date(cita.getTime() + 4 * 3_600_000).toISOString() : null,
              motivo: aviso && aviso >= ahora ? null : motivo,
              motivo_comentario: lista && azar() < 0.35 ? lista[Math.floor(azar() * lista.length)] : null,
              fuente: canal === "sms" ? "sms" : "web", canal_acceso: canal, sesion, llevar: azar() < 0.4 ? "Resultados de exámenes" : null,
            });
            mensajes.push({ tipo: "confirmacion", estado: "enviado", enviar_en: creado.toISOString() });
            for (const [tm, h] of [["cuatro_dias", 96], ["un_dia", 24], ["mismo_dia", 3]] as const) {
              const e = new Date(cita.getTime() - h * 3_600_000);
              if (e > creado) mensajes.push({ tipo: tm, estado: e > ahora ? "pendiente" : aviso && aviso < e ? "omitido" : azar() < 0.02 ? "fallido" : "enviado", enviar_en: e.toISOString() });
            }
          }
        }
        if (azar() < 0.18) {
          const c = elegir(admin.map((x) => [x, x.necesidades.length ? 3 : 1] as [typeof x, number]));
          eventos.push({ creado_en: t.toISOString(), tipo: "contacto", sesion, canal, servicio: c.servicio, numero: c.numero,
            necesidad: c.necesidades.length ? elegir([["cancelar", 4], ["cambiar", 3], ["consultar", 2], ["", 3]]) || null : null });
        }
        if (azar() < 0.25) {
          const s = elegir(sectores.map((x, i) => [x, i === 7 ? 5 : 8 - i] as [string, number]));
          consultas.push({ origen: s, creado_en: t.toISOString() });
          eventos.push({ creado_en: t.toISOString(), tipo: "transporte_opcion", sesion, canal, detalle: s === "direccion" ? "direccion" : `sector:${s}` });
          eventos.push({ creado_en: t.toISOString(), tipo: "transporte_opcion", sesion, canal, detalle: elegir([["google_maps", 6], ["moovit", 3], ["ubicate", 2], ["uber", 1]]) });
        }
      }
    }
  }
  return { recordatorios, eventos, consultas, visitas: [], mensajes };
}
