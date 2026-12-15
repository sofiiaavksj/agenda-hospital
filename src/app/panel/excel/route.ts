import { crearExcel } from "@/lib/excel";
import { cargarPeriodo, sesionValida } from "../comun";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Un único Excel con todas las estadísticas del período elegido (7, 15 o 30 días). */
export async function GET(req: Request) {
  if (!(await sesionValida())) return new Response("No autorizado", { status: 401 });
  const u = new URL(req.url).searchParams;
  const dias = u.get("dias") === "7" ? 7 : u.get("dias") === "15" ? 15 : 30;
  const ejemplo = u.get("ejemplo") === "1";
  const d = await cargarPeriodo(dias, ejemplo);
  const archivo = await crearExcel({ r: d.r, filas: d.filas, desde: d.desde, hasta: d.hasta, dias, ejemplo, generado: new Date() });
  const nombre = `${ejemplo ? "EJEMPLO-" : ""}estadisticas-hospital-${d.desde}-al-${d.hasta}.xlsx`;
  return new Response(new Uint8Array(archivo), {
    headers: {
      "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      "Content-Disposition": `attachment; filename="${nombre}"`,
      "Cache-Control": "no-store",
    },
  });
}
