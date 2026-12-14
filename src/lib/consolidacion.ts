import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { agregarDiario, sumarDias, type DatosCrudos, type Fila } from "./estadisticas";
import { chileDateKey, fromChileLocal } from "./time";

const PAGINA = 1000;
/** Días que se recalculan en cada consolidación (los registros individuales duran 30). */
export const VENTANA_DIAS = 29;
/** Los registros de citas se borran 30 días después de la cita (política vigente). */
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

const clave = (f: Pick<Fila, "fecha" | "metrica" | "dimension">) => `${f.fecha}\u0000${f.metrica}\u0000${f.dimension}`;

export interface ResultadoConsolidacion { ok: boolean; desde: string; hasta: string; filas: number; detalle: string; tablaHistorial: boolean; registro?: number }

/**
 * Consolida las estadísticas de los últimos 29 días (los registros de esos días
 * están completos). Se puede ejecutar muchas veces: cada día se recalcula y sus
 * valores se reemplazan, sin duplicarse. Así también se incorporan las
 * respuestas que llegan después de la cita.
 */
export async function consolidar(sb: SupabaseClient, ahora = new Date()): Promise<ResultadoConsolidacion> {
  const hasta = chileDateKey(ahora);
  const desde = sumarDias(hasta, -(VENTANA_DIAS - 1));
  const base = { desde, hasta, filas: 0, tablaHistorial: true };
  try {
    const prueba = await sb.from("estadisticas_diarias").select("fecha").limit(1);
    if (prueba.error) return { ...base, ok: false, tablaHistorial: false, detalle: "La tabla del historial no existe: falta ejecutar la migración de diciembre." };

    const { datos, faltantes } = await traerCrudos(sb, fromChileLocal(desde).toISOString());
    const filas = agregarDiario(datos, desde, hasta, ahora);
    const ahoraIso = ahora.toISOString();

    for (let i = 0; i < filas.length; i += 500) {
      const { error } = await sb.from("estadisticas_diarias").upsert(filas.slice(i, i + 500).map((f) => ({ ...f, actualizado_en: ahoraIso })), { onConflict: "fecha,metrica,dimension" });
      if (error) throw new Error(`Guardar estadísticas: ${error.message}`);
    }
    // Filas de la ventana que ya no corresponden (por ejemplo, una respuesta que cambió de categoría).
    const existentes = await todo<Fila>((a, b) => sb.from("estadisticas_diarias").select("fecha, metrica, dimension, valor").gte("fecha", desde).lte("fecha", hasta).order("fecha").range(a, b));
    const nuevas = new Set(filas.map(clave));
    for (const f of existentes) {
      if (nuevas.has(clave(f))) continue;
      const { error } = await sb.from("estadisticas_diarias").delete().eq("fecha", f.fecha).eq("metrica", f.metrica).eq("dimension", f.dimension);
      if (error) throw new Error(`Limpiar estadísticas: ${error.message}`);
    }
    // Verificación: lo guardado coincide con lo calculado, fila por fila.
    const guardado = await todo<Fila>((a, b) => sb.from("estadisticas_diarias").select("fecha, metrica, dimension, valor").gte("fecha", desde).lte("fecha", hasta).order("fecha").range(a, b));
    const calc = new Map(filas.map((f) => [clave(f), f.valor]));
    const coincide = guardado.length === filas.length && guardado.every((f) => calc.get(clave(f)) === f.valor);
    if (!coincide) throw new Error(`Verificación fallida: se calcularon ${filas.length} filas y se leyeron ${guardado.length}.`);

    const dias: { fecha: string; actualizado_en: string }[] = [];
    for (let f = desde; f <= hasta; f = sumarDias(f, 1)) dias.push({ fecha: f, actualizado_en: ahoraIso });
    const { error: errDias } = await sb.from("consolidacion_dias").upsert(dias, { onConflict: "fecha" });
    if (errDias) throw new Error(`Marcar días: ${errDias.message}`);

    // Visitas y consultas de transporte anteriores a la ventana (no se borran a los 30 días):
    // se agregan sólo si aún no estaban, sin reemplazar lo guardado.
    const antes = sumarDias(desde, -1);
    const inicio = sumarDias(hasta, -360);
    const legadoCrudo: DatosCrudos = { recordatorios: [], eventos: [], mensajes: [], ...(await (async () => {
      const { datos } = await traerCrudos(sb, fromChileLocal(inicio).toISOString());
      return { consultas: datos.consultas, visitas: datos.visitas };
    })()) };
    const filasLegado = agregarDiario(legadoCrudo, inicio, antes, ahora);
    for (let i = 0; i < filasLegado.length; i += 500) {
      await sb.from("estadisticas_diarias").upsert(filasLegado.slice(i, i + 500), { onConflict: "fecha,metrica,dimension", ignoreDuplicates: true });
    }

    const detalle = `${filas.length} filas verificadas${faltantes.length ? `; sin datos de: ${faltantes.join(", ")}` : ""}.`;
    const { data: reg } = await sb.from("consolidaciones").insert({ desde, hasta, filas: filas.length, ok: true, detalle }).select("id").single();
    return { ...base, ok: true, filas: filas.length, detalle, registro: reg?.id };
  } catch (e) {
    const detalle = String(e instanceof Error ? e.message : e).slice(0, 480);
    try { await sb.from("consolidaciones").insert({ desde, hasta, filas: 0, ok: false, detalle }); } catch { /* sin bitácora */ }
    return { ...base, ok: false, detalle };
  }
}

/**
 * Borra los datos personales según la política vigente (30 días después de la
 * cita), pero sólo cuando las estadísticas de ese día ya quedaron consolidadas.
 * Nunca borra recordatorios de citas futuras.
 */
export async function depurar(sb: SupabaseClient, c: ResultadoConsolidacion, ahora = new Date()) {
  const limite = new Date(ahora.getTime() - RETENCION_DIAS * 86_400_000);
  // Sin historial (migración pendiente): se mantiene la política anterior tal cual.
  if (!c.tablaHistorial) {
    const { count } = await sb.from("recordatorios").delete({ count: "exact" }).lt("cita_en", limite.toISOString());
    return { borrados: count ?? 0, retenidos: 0, motivo: "sin historial" };
  }
  // Si la consolidación de esta ejecución falló, no se borra nada: se reintenta en la próxima.
  if (!c.ok) return { borrados: 0, retenidos: 0, motivo: "consolidación no verificada" };

  const { data: diasData } = await sb.from("consolidacion_dias").select("fecha").order("fecha");
  const consolidados = new Set((diasData ?? []).map((d: { fecha: string }) => d.fecha));
  const primero = [...consolidados].sort()[0];

  const candidatos = await todo<{ id: string; cita_en: string }>((a, b) => sb.from("recordatorios").select("id, cita_en").lt("cita_en", limite.toISOString()).order("cita_en").range(a, b));
  // Se borra si su día quedó consolidado, o si es anterior al inicio del historial
  // (esos días ya estaban incompletos y no se pueden reconstruir).
  const borrar = candidatos.filter((r) => { const f = chileDateKey(new Date(r.cita_en)); return consolidados.has(f) || (primero !== undefined && f < primero); });
  let borrados = 0;
  for (let i = 0; i < borrar.length; i += 200) {
    const { count } = await sb.from("recordatorios").delete({ count: "exact" }).in("id", borrar.slice(i, i + 200).map((r) => r.id)).lt("cita_en", limite.toISOString());
    borrados += count ?? 0;
  }
  // Eventos anónimos: mismo plazo y misma verificación (hasta el primer día sin consolidar).
  const limiteDia = chileDateKey(limite);
  let corte = limiteDia;
  if (primero !== undefined) for (let f = primero; f < limiteDia; f = sumarDias(f, 1)) if (!consolidados.has(f)) { corte = f; break; }
  await sb.from("eventos").delete().lt("creado_en", fromChileLocal(corte).toISOString()).lt("creado_en", limite.toISOString());
  await sb.from("consultas_transporte").delete().lt("creado_en", new Date(ahora.getTime() - 365 * 86_400_000).toISOString());

  // Historial: se conserva durante el período autorizado por el hospital (HISTORIAL_MESES; sin valor, no se borra).
  const meses = Number(process.env.HISTORIAL_MESES);
  if (Number.isFinite(meses) && meses > 0) {
    const corte = new Date(ahora); corte.setUTCMonth(corte.getUTCMonth() - meses);
    await sb.from("estadisticas_diarias").delete().lt("fecha", chileDateKey(corte));
  }
  if (c.registro) await sb.from("consolidaciones").update({ borrados }).eq("id", c.registro);
  return { borrados, retenidos: candidatos.length - borrar.length, motivo: "ok" };
}

/** Filas del historial en un rango, y la fecha desde la que hay historial completo. */
export async function traerHistorial(sb: SupabaseClient, desde: string, hasta: string) {
  try {
    const filas = await todo<Fila>((a, b) => sb.from("estadisticas_diarias").select("fecha, metrica, dimension, valor").gte("fecha", desde).lte("fecha", hasta).order("fecha").order("metrica").order("dimension").range(a, b));
    const { data: primero } = await sb.from("consolidacion_dias").select("fecha").order("fecha").limit(1);
    const { data: primeraFila } = await sb.from("estadisticas_diarias").select("fecha").order("fecha").limit(1);
    const { data: ultimas } = await sb.from("consolidaciones").select("ejecutado_en, ok, filas, borrados, detalle, desde, hasta").order("ejecutado_en", { ascending: false }).limit(5);
    return { filas, cobertura: primero?.[0]?.fecha as string | undefined, primerDato: primeraFila?.[0]?.fecha as string | undefined, ultimas: ultimas ?? [], disponible: true };
  } catch {
    return { filas: [] as Fila[], cobertura: undefined, primerDato: undefined, ultimas: [] as any[], disponible: false };
  }
}
