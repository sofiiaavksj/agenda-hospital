import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { DatosCrudos } from "./estadisticas";

/**
 * Lectura de registros para el panel y borrado según la política vigente.
 * La plataforma no guarda historial interno: las estadísticas se calculan sobre
 * los registros de los últimos 30 días, y el hospital las conserva descargando el Excel.
 */
const PAGINA = 1000;
/** Los registros se borran 30 días después de la cita (política vigente). */
export const RETENCION_DIAS = 30;

/** Trae todas las filas de una consulta, de a 1.000 (límite de la API). */
async function todo<T>(consulta: (desde: number, hasta: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>) {
  const filas: T[] = [];
  for (let i = 0; ; i += PAGINA) {
    const { data, error } = await consulta(i, i + PAGINA - 1);
    if (error) throw new Error(error.message);
    filas.push(...(data ?? []));
    if (!data || data.length < PAGINA) return filas;
  }
}

/** Si una tabla nueva aún no existe (migración pendiente), se trata como vacía. */
async function opcional<T>(p: Promise<T[]>, faltantes: string[], nombre: string): Promise<T[]> {
  try { return await p; } catch (e) {
    if (/does not exist|schema cache|relation|column/i.test(String(e))) { faltantes.push(nombre); return []; }
    throw e;
  }
}

const COLS_REC = "creado_en, cita_en, canal, rango, especialidad, anulado_en, no_asistira_en, asistio, asistio_respondido_en, motivo, motivo_comentario, fuente, canal_acceso, sesion, llevar";

/** Registros individuales desde una fecha, sin contactos ni nombres. */
export async function traerCrudos(sb: SupabaseClient, desdeIso: string): Promise<{ datos: DatosCrudos; faltantes: string[] }> {
  const faltantes: string[] = [];
  const recPromesa = (async () => {
    const filtro = `creado_en.gte.${desdeIso},cita_en.gte.${desdeIso},no_asistira_en.gte.${desdeIso},asistio_respondido_en.gte.${desdeIso},anulado_en.gte.${desdeIso}`;
    try {
      return await todo<any>((a, b) => sb.from("recordatorios").select(COLS_REC).or(filtro).order("creado_en").range(a, b));
    } catch (e) {
      // Sin la migración de diciembre faltan sesion y canal_acceso; sin la de noviembre, más columnas.
      faltantes.push("recordatorios (columnas nuevas)");
      return await todo<any>((a, b) => sb.from("recordatorios").select("*").or(filtro).order("creado_en").range(a, b));
    }
  })();
  const [recordatorios, eventos, consultas, visitas, mensajes] = await Promise.all([
    recPromesa,
    opcional(todo<any>((a, b) => sb.from("eventos").select("creado_en, tipo, sesion, canal, servicio, numero, necesidad, detalle").gte("creado_en", desdeIso).order("id").range(a, b)), faltantes, "eventos"),
    opcional(todo<any>((a, b) => sb.from("consultas_transporte").select("origen, creado_en").gte("creado_en", desdeIso).order("id").range(a, b)), faltantes, "consultas_transporte"),
    opcional(todo<any>((a, b) => sb.from("visitas").select("fuente, creado_en").gte("creado_en", desdeIso).order("id").range(a, b)), faltantes, "visitas"),
    opcional(todo<any>((a, b) => sb.from("mensajes").select("tipo, estado, enviar_en").gte("enviar_en", desdeIso).order("id").range(a, b)), faltantes, "mensajes"),
  ]);
  return { datos: { recordatorios, eventos, consultas, visitas, mensajes }, faltantes };
}


/**
 * Política de eliminación (sin cambios): los datos de cada cita se borran 30 días
 * después de la cita; los eventos anónimos, a los 30 días; las consultas de
 * transporte, al año. Nunca borra recordatorios de citas futuras.
 */
export async function depurar(sb: SupabaseClient, ahora = new Date()) {
  const limite = new Date(ahora.getTime() - RETENCION_DIAS * 86_400_000).toISOString();
  const { count } = await sb.from("recordatorios").delete({ count: "exact" }).lt("cita_en", limite);
  await sb.from("eventos").delete().lt("creado_en", limite); // si la tabla no existe, no pasa nada
  await sb.from("consultas_transporte").delete().lt("creado_en", new Date(ahora.getTime() - 365 * 86_400_000).toISOString());
  return { borrados: count ?? 0 };
}
