import "server-only";
import Link from "next/link";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { COOKIE, credenciales, firmaSesion } from "@/lib/panel-auth";
import { db } from "@/lib/supabase";
import { traerCrudos } from "@/lib/consolidacion";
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

export const PESTANAS = [
  { id: "resumen", label: "Resumen" },
  { id: "historial", label: "Historial" },
  { id: "contactos", label: "Contactos" },
  { id: "configuracion", label: "Configuración" },
] as const;
export type Pestana = (typeof PESTANAS)[number]["id"];

export function Encabezado({ pestana, ejemplo: esEjemplo, enlace }: { pestana: Pestana; ejemplo: boolean; enlace: (c: Record<string, string | undefined>) => string }) {
  return (
    <header className="bg-azul-dark text-white">
      <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 pt-4 sm:px-5">
        <div className="flex items-center gap-3">
          <Marca />
          <div>
            <p className="text-lg font-bold leading-tight">Panel del hospital</p>
            <p className="text-sm text-white/75">Uso de la plataforma e inasistencia</p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          {pestana !== "configuracion" && (
            <Link href={enlace({ ejemplo: esEjemplo ? undefined : "1" })} className="rounded-full border border-white/40 px-3 py-1.5 font-bold hover:border-sol hover:text-sol">
              {esEjemplo ? "Ver datos reales" : "Ver con datos de ejemplo"}
            </Link>
          )}
          <Link href="/" className="rounded-full px-3 py-1.5 font-bold text-white/80 hover:text-white">Ir a la página</Link>
          <form action={salir}><button className="rounded-full px-3 py-1.5 font-bold text-white/80 underline-offset-4 hover:underline">Salir</button></form>
        </div>
      </div>
      <nav aria-label="Secciones del panel" className="mx-auto mt-3 flex max-w-6xl gap-1 overflow-x-auto px-4 sm:px-5">
        {PESTANAS.map((p) => (
          <Link key={p.id} href={enlace({ tab: p.id === "resumen" ? undefined : p.id })} aria-current={p.id === pestana ? "page" : undefined}
            className={`whitespace-nowrap rounded-t-xl px-4 py-2.5 font-bold ${p.id === pestana ? "bg-mist text-azul-dark" : "text-white/85 hover:bg-white/10"}`}>
            {p.label}
          </Link>
        ))}
      </nav>
    </header>
  );
}

export function Filtro({ opciones, actual, enlace, etiqueta }: { opciones: { valor: string; label: string }[]; actual: string; enlace: (v: string) => string; etiqueta: string }) {
  return (
    <nav aria-label={etiqueta} className="flex flex-wrap gap-1 rounded-full bg-white p-1 ring-1 ring-line">
      {opciones.map((o) => (
        <Link key={o.valor} href={enlace(o.valor)} aria-current={o.valor === actual ? "page" : undefined}
          className={`rounded-full px-3 py-1.5 text-sm font-bold ${o.valor === actual ? "bg-azul text-white" : "text-ink hover:bg-azul-soft"}`}>{o.label}</Link>
      ))}
    </nav>
  );
}

export function Descargas({ items }: { items: { href: string; label: string }[] }) {
  return (
    <details className="relative">
      <summary className="cursor-pointer list-none rounded-full bg-white px-4 py-2 text-sm font-bold ring-1 ring-line hover:ring-azul">Descargar CSV (Excel)</summary>
      <ul className="absolute right-0 z-20 mt-2 w-64 rounded-xl border border-line bg-white p-2 text-sm shadow-lg">
        {items.map((i) => <li key={i.href}><a href={i.href} className="block rounded-lg px-3 py-2 hover:bg-azul-soft">{i.label}</a></li>)}
      </ul>
    </details>
  );
}
