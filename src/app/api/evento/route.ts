import { NextResponse, type NextRequest } from "next/server";
import { db } from "@/lib/supabase";
import { COOKIE_CANAL, COOKIE_SID, OPCIONES_COOKIE, TIPOS_EVENTO, esCanal, esSid, nuevoSid } from "@/lib/sesion";

export const dynamic = "force-dynamic";

const texto = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/[\u0000-\u001f]/g, "").trim().slice(0, max) || null : null);

/**
 * Registro anónimo de uso: ingreso a la página, inicio del formulario, clic en
 * un botón de llamada u opción de transporte. No guarda datos personales.
 * Nunca bloquea al paciente: cualquier error se ignora.
 */
export async function POST(req: NextRequest) {
  let body: Record<string, unknown> = {};
  try { body = JSON.parse(await req.text()); } catch { /* cuerpo vacío o inválido */ }
  const tipo = body.tipo;
  const res = new NextResponse(null, { status: 204 });
  if (typeof tipo !== "string" || !(TIPOS_EVENTO as readonly string[]).includes(tipo)) return res;

  let sid = req.cookies.get(COOKIE_SID)?.value;
  if (!esSid(sid)) { sid = nuevoSid(); res.cookies.set(COOKIE_SID, sid, OPCIONES_COOKIE); }
  // El canal se fija al entrar (link del SMS o ?origen=qr del afiche) y se mantiene durante la visita.
  let canal = req.cookies.get(COOKIE_CANAL)?.value;
  if (esCanal(body.origen) && (tipo === "ingreso" || !esCanal(canal))) { canal = body.origen; res.cookies.set(COOKIE_CANAL, canal, OPCIONES_COOKIE); }
  if (!esCanal(canal)) { canal = "otro"; res.cookies.set(COOKIE_CANAL, canal, OPCIONES_COOKIE); }

  const necesidad = ["cancelar", "cambiar", "consultar"].includes(String(body.necesidad)) ? String(body.necesidad) : null;
  const numero = typeof body.numero === "string" && /^\d{3,12}$/.test(body.numero) ? body.numero : null;
  try {
    await db().from("eventos").insert({
      tipo, sesion: sid, canal, necesidad, numero,
      servicio: texto(body.servicio, 80), pagina: texto(body.pagina, 40), detalle: texto(body.detalle, 40),
    });
  } catch { /* no bloquea */ }
  return res;
}
