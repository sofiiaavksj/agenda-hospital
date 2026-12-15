import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { db } from "@/lib/supabase";
import { despachar } from "@/lib/despacho";
import { depurar } from "@/lib/datos-panel";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function autorizado(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const a = Buffer.from(req.headers.get("authorization") ?? ""), b = Buffer.from(`Bearer ${secret}`);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Tarea programada (cada hora):
 *  1. Envía los avisos vencidos (toma los mensajes de forma atómica: dos
 *     ejecuciones simultáneas no duplican envíos).
 *  2. Borra los datos de citas con más de 30 días (política vigente).
 */
export async function GET(req: NextRequest) {
  if (!autorizado(req)) return NextResponse.json({ error: "No autorizado" }, { status: 401 });
  const sb = db();
  const resumen: Record<string, number> = {};

  const { data: lote, error } = await sb.rpc("tomar_mensajes_pendientes", { p_limite: 200 });
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  for (const m of (lote ?? []) as { id: string; recordatorio_id: string; tipo: any }[]) {
    const estado = await despachar(sb, m).catch(async (e) => {
      await sb.from("mensajes").update({ estado: "fallido", error: String(e) }).eq("id", m.id);
      return "fallido";
    });
    resumen[estado ?? "omitido"] = (resumen[estado ?? "omitido"] ?? 0) + 1;
  }

  const { borrados } = await depurar(sb);
  return NextResponse.json({ ok: true, procesados: (lote ?? []).length, resumen, borrados });
}
