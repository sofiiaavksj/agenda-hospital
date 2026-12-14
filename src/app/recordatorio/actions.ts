"use server";
import { cookies, headers } from "next/headers";
import { COOKIE_RECORDATORIO, COOKIE_RECORDATORIO_OPCIONES } from "@/lib/recordatorio-cookie";
import { redirect } from "next/navigation";
import { db } from "@/lib/supabase";
import { planificar, normalizarCelular, normalizarCorreo, RANGOS, AVISOS, type Aviso, type Rango } from "@/lib/agenda";
import { fromChileLocal, DAY } from "@/lib/time";
import { crearToken, hashIp } from "@/lib/token";
import { despachar } from "@/lib/despacho";
import { canalesActivos, type Canal } from "@/lib/canales";
import { leerLlevar } from "@/lib/llevar";
import { COOKIE_CANAL, COOKIE_SID, esCanal, esSid } from "@/lib/sesion";

export interface Estado { error?: string; campo?: string }

const s = (f: FormData, k: string) => String(f.get(k) ?? "").trim();

export async function crearRecordatorio(_: Estado, f: FormData): Promise<Estado> {
  if (s(f, "sitio_web")) return { error: "No se pudo registrar." }; // trampa para robots

  // Fecha y hora de la cita
  let citaEn: Date;
  try { citaEn = fromChileLocal(`${s(f, "fecha")}T${s(f, "hora")}`); }
  catch { return { error: "Indique la fecha y la hora de su cita.", campo: "fecha" }; }
  const ahora = Date.now();
  if (citaEn.getTime() < ahora + 60 * 60_000) return { error: "La cita debe ser al menos en una hora más.", campo: "fecha" };
  if (citaEn.getTime() > ahora + 180 * DAY) return { error: "Sólo registramos citas dentro de los próximos 6 meses.", campo: "fecha" };

  // Canal y contacto
  const canal = s(f, "canal");
  if (!canalesActivos().includes(canal as Canal)) return { error: "Elija cómo quiere recibir el aviso.", campo: "canal" };
  const contacto = canal === "email" ? normalizarCorreo(s(f, "contacto")) : normalizarCelular(s(f, "contacto"));
  if (!contacto) {
    return {
      error: canal === "email" ? "Revise el correo electrónico." : "Revise el celular. Ejemplo: 9 1234 5678, o con código de país si es extranjero (+58…).",
      campo: "contacto",
    };
  }

  const avisos = f.getAll("avisos").map(String).filter((a): a is Aviso => a in AVISOS);
  if (avisos.length === 0) return { error: "Elija al menos un aviso.", campo: "avisos" };
  const rango = s(f, "rango") as Rango;
  if (!(rango in RANGOS)) return { error: "Elija el horario para recibir los avisos.", campo: "rango" };
  if (f.get("consentimiento") !== "on") return { error: "Para enviarle avisos necesitamos su autorización.", campo: "consentimiento" };

  const direccion = s(f, "direccion").replace(/\s+/g, " ").slice(0, 150) || null;
  const fuente = s(f, "fuente") === "sms" ? "sms" : "web";
  const sb = db();

  // Límites contra abuso
  const ip = ((await headers()).get("x-forwarded-for") ?? "").split(",")[0].trim() || "desconocida";
  const ipHash = hashIp(ip);
  const haceUnaHora = new Date(ahora - 60 * 60_000).toISOString();
  const { count: porIp } = await sb.from("recordatorios").select("id", { count: "exact", head: true })
    .eq("ip_hash", ipHash).gte("creado_en", haceUnaHora);
  if ((porIp ?? 0) >= 10) return { error: "Se registraron muchos recordatorios desde esta conexión. Intente más tarde." };
  const { count: porContacto } = await sb.from("recordatorios").select("id", { count: "exact", head: true })
    .eq("contacto", contacto).is("anulado_en", null).gt("cita_en", new Date().toISOString());
  if ((porContacto ?? 0) >= 5) return { error: "Este contacto ya tiene 5 recordatorios activos. Anule alguno desde el enlace que recibió." };

  const base = {
    nombre: s(f, "nombre").slice(0, 80) || null,
    canal, contacto,
    cita_en: citaEn.toISOString(),
    especialidad: s(f, "especialidad").slice(0, 80) || null,
    lugar: s(f, "lugar").slice(0, 120) || null,
    rango, ip_hash: ipHash, consentimiento_en: new Date().toISOString(),
  };
  const llevar = leerLlevar(f.getAll("llevar").map(String), s(f, "llevar_otro"));
  // Se intenta con todas las columnas; si alguna migración aún no se ejecuta en
  // Supabase, se guarda sin las columnas que faltan (la página sigue funcionando).
  // Sesión anónima y canal de acceso (SMS, QR u otro), para las estadísticas por canal.
  const galletas = await cookies();
  const sid = galletas.get(COOKIE_SID)?.value;
  const canalCookie = galletas.get(COOKIE_CANAL)?.value;
  const canal_acceso = fuente === "sms" ? "sms" : esCanal(canalCookie) ? canalCookie : "otro";
  const intentos = [
    { ...base, direccion_origen: direccion, fuente, llevar, sesion: esSid(sid) ? sid : null, canal_acceso },
    { ...base, direccion_origen: direccion, fuente, llevar },
    { ...base, direccion_origen: direccion, fuente },
    base,
  ];
  let r: { id: string } | null = null;
  let error: { message: string } | null = null;
  for (const fila of intentos) {
    ({ data: r, error } = await sb.from("recordatorios").insert(fila).select("id").single());
    if (!error || !/llevar|direccion_origen|fuente|sesion|canal_acceso|column/i.test(error.message)) break;
  }
  if (error || !r) return { error: "No se pudo registrar. Intente nuevamente." };

  const plan = planificar(citaEn, rango, avisos);
  const filas = (lista: typeof plan) => lista.map((p) => ({
    recordatorio_id: r!.id, tipo: p.tipo, enviar_en: p.enviarEn.toISOString(),
    // La confirmación se envía ahora mismo: se reserva como "enviado" para que la tarea no la repita.
    estado: p.tipo === "confirmacion" ? "enviado" : "pendiente",
  }));
  const { error: errMsgs } = await sb.from("mensajes").insert(filas(plan));
  // Si la migración de diciembre aún no se ejecuta, el aviso de 4 días no existe: se programa el resto.
  if (errMsgs) await sb.from("mensajes").insert(filas(plan.filter((p) => p.tipo !== "cuatro_dias")));
  const { data: conf } = await sb.from("mensajes").select("id, recordatorio_id, tipo").eq("recordatorio_id", r.id).eq("tipo", "confirmacion").single();
  if (conf) await despachar(sb, conf);

  galletas.set(COOKIE_RECORDATORIO, "1", { ...COOKIE_RECORDATORIO_OPCIONES, secure: process.env.NODE_ENV === "production" });
  redirect(`/r/${crearToken(r.id)}?nuevo=1`);
}
