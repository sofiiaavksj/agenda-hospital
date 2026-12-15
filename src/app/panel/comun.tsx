import "server-only";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, credenciales, firmaSesion } from "@/lib/panel-auth";
import { db } from "@/lib/supabase";
import { traerCrudos } from "@/lib/datos-panel";
import { agregarDiario, resumir, sumarDias, type DatosCrudos, type Fila } from "@/lib/estadisticas";
import { datosEjemplo } from "@/lib/ejemplo";
import { chileDateKey, fromChileLocal } from "@/lib/time";
import { Marca } from "@/components/Shell";
import { salir } from "./ingresar/actions";

/** Verifica la sesión del panel en el servidor. Se usa en cada página, acción y descarga. */
export async function sesionValida() {
  const { usuario, clave } = credenciales();
  const sesion = (await cookies()).get(COOKIE)?.value;
  return !!usuario && !!clave && sesion === (await firmaSesion());
}
export async function exigirSesion() {
  if (!(await sesionValida())) redirect("/panel/ingresar");
}

// Los datos de ejemplo se generan una vez por día y nunca se guardan.
let ejemploCache: { dia: string; datos: DatosCrudos; filas: Fila[] } | null = null;
export function ejemplo(ahora = new Date()) {
  const dia = chileDateKey(ahora);
  if (ejemploCache?.dia !== dia) {
    const datos = datosEjemplo(ahora);
    ejemploCache = { dia, datos, filas: agregarDiario(datos, sumarDias(dia, -400), dia, ahora) };
  }
  return ejemploCache;
}

/** Período actual (últimos 7 o 30 días), calculado desde los registros individuales. */
export async function cargarPeriodo(dias: number, usarEjemplo: boolean) {
  const ahora = new Date();
  const hasta = chileDateKey(ahora);
  const desde = sumarDias(hasta, -(dias - 1));
  if (usarEjemplo) {
    const e = ejemplo(ahora);
    const filas = e.filas.filter((f) => f.fecha >= desde && f.fecha <= hasta);
    const recs = e.datos.recordatorios.filter((r) => chileDateKey(new Date(r.cita_en)) >= desde);
    return { filas, r: resumir(filas), recs, desde, hasta, faltantes: [] as string[] };
  }
  const { datos, faltantes } = await traerCrudos(db(), fromChileLocal(desde).toISOString());
  const filas = agregarDiario(datos, desde, hasta, ahora);
  const recs = datos.recordatorios.filter((r) => chileDateKey(new Date(r.cita_en)) >= desde);
  return { filas, r: resumir(filas), recs, desde, hasta, faltantes };
}

export const fmtPct = (v: number | null) => (v === null || !Number.isFinite(v) ? "—" : `${Math.round(v * 100)} %`);
export const fmtFecha = (iso: string) => { const [y, m, d] = iso.split("-"); return `${d}-${m}-${y}`; };

export function Tarjeta({ titulo, children, className = "", nota }: { titulo: string; children: React.ReactNode; className?: string; nota?: React.ReactNode }) {
  return (
    <section className={`min-w-0 rounded-2xl border border-line bg-white p-5 ${className}`}>
      <h2 className="text-lg font-bold">{titulo}</h2>
      {nota && <div className="mt-1 text-sm text-ink-soft">{nota}</div>}
      <div className="mt-4">{children}</div>
    </section>
  );
}

export function Indicador({ titulo, valor, detalle, tono = "normal" }: { titulo: string; valor: string; detalle?: React.ReactNode; tono?: "normal" | "alerta" | "aviso" }) {
  const color = tono === "alerta" ? "text-[#A52818]" : tono === "aviso" ? "text-[#7A5600]" : "text-azul-dark";
  return (
    <div className="min-w-0 rounded-2xl border border-line bg-white p-4">
      <dt className="text-sm font-bold text-ink-soft">{titulo}</dt>
      <dd className={`mt-1 text-3xl font-bold tabular-nums tracking-tight ${color}`}>{valor}</dd>
      {detalle && <dd className="mt-1 text-sm text-ink-soft">{detalle}</dd>}
    </div>
  );
}

export function Advertencia({ children }: { children: React.ReactNode }) {
  return <p role="note" className="rounded-xl border border-sol bg-sol-soft px-4 py-2.5 text-sm">{children}</p>;
}

/** Encabezado del panel: marca, período, Excel, datos de ejemplo, configuración y salir. */
export function Encabezado({ dias, ejemplo: esEjemplo, enlace, enConfiguracion = false }: {
  dias?: number; ejemplo?: boolean; enlace?: (c: Record<string, string | undefined>) => string; enConfiguracion?: boolean;
}) {
  return (
    <header className="bg-azul-dark text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-5">
        <Link href="/panel" className="flex items-center gap-3">
          <Marca />
          <div>
            <p className="text-lg font-bold leading-tight">Panel del hospital</p>
            <p className="text-sm text-white/75">{enConfiguracion ? "Configuración de teléfonos" : "Resultados de la plataforma"}</p>
          </div>
        </Link>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {!enConfiguracion && enlace && dias && (
            <>
              <nav aria-label="Período" className="flex rounded-full bg-white/10 p-1">
                {[7, 15, 30].map((d) => (
                  <Link key={d} href={enlace({ dias: d === 30 ? undefined : String(d) })} aria-current={d === dias ? "page" : undefined}
                    className={`rounded-full px-3 py-1.5 font-bold ${d === dias ? "bg-sol text-ink" : "text-white hover:bg-white/10"}`}>{d} días</Link>
                ))}
              </nav>
              <a href={`/panel/excel?dias=${dias}${esEjemplo ? "&ejemplo=1" : ""}`} className="rounded-full bg-white px-4 py-1.5 font-bold text-azul-dark hover:bg-sol">Descargar Excel</a>
              <Link href={enlace({ ejemplo: esEjemplo ? undefined : "1" })} className="rounded-full border border-white/40 px-3 py-1.5 font-bold hover:border-sol hover:text-sol">
                {esEjemplo ? "Ver datos reales" : "Ver datos de ejemplo"}
              </Link>
            </>
          )}
          {enConfiguracion
            ? <Link href="/panel" className="rounded-full border border-white/40 px-3 py-1.5 font-bold hover:border-sol hover:text-sol">Volver a las estadísticas</Link>
            : <Link href="/panel/configuracion" className="px-2 py-1.5 font-bold text-white/80 hover:text-white" title="Administrar teléfonos">Configuración</Link>}
          <form action={salir}><button className="px-2 py-1.5 font-bold text-white/80 underline-offset-4 hover:underline">Cerrar sesión</button></form>
        </div>
      </div>
    </header>
  );
}
