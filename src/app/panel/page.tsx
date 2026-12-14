import { db } from "@/lib/supabase";
import { traerHistorial } from "@/lib/consolidacion";
import { sumarDias, type Fila } from "@/lib/estadisticas";
import { chileDateKey } from "@/lib/time";
import { Advertencia, Descargas, Encabezado, Filtro, cargarPeriodo, ejemplo, exigirSesion, fmtFecha, PESTANAS, type Pestana } from "./comun";
import { VistaResumen } from "./VistaResumen";
import { VistaContactos } from "./VistaContactos";
import { VistaHistorial, RANGOS_HISTORIAL, rangoHistorial } from "./VistaHistorial";
import { VistaConfiguracion } from "./VistaConfiguracion";

export const metadata = { title: "Panel del hospital", robots: { index: false } };
export const dynamic = "force-dynamic";

type SP = { tab?: string; dias?: string; ejemplo?: string; rango?: string; desde?: string; hasta?: string; ok?: string; error?: string };

export default async function Panel(props: { searchParams: Promise<SP> }) {
  await exigirSesion(); // sin sesión válida, a la página de ingreso (verificado en el servidor)
  const sp = await props.searchParams;
  const pestana: Pestana = PESTANAS.some((p) => p.id === sp.tab) ? (sp.tab as Pestana) : "resumen";
  const esEjemplo = sp.ejemplo === "1" && pestana !== "configuracion";
  const dias = sp.dias === "7" ? 7 : 30; // los registros individuales se conservan 30 días
  const enlace = (cambios: Record<string, string | undefined>) => {
    const base: Record<string, string | undefined> = { tab: pestana === "resumen" ? undefined : pestana, ejemplo: esEjemplo ? "1" : undefined, dias: sp.dias, rango: sp.rango, desde: sp.desde, hasta: sp.hasta };
    const todo = { ...base, ...cambios };
    if ("tab" in cambios) { delete todo.rango; delete todo.desde; delete todo.hasta; if (cambios.tab === "configuracion") delete todo.ejemplo; }
    const p = new URLSearchParams(Object.entries(todo).filter(([, v]) => v) as [string, string][]);
    return `/panel${p.size ? `?${p}` : ""}`;
  };
  const csv = (tipo: string, extra = "") => `/panel/exportar?tipo=${tipo}${extra}`;

  let contenido: React.ReactNode;
  if (pestana === "resumen" || pestana === "contactos") {
    const datos = await cargarPeriodo(dias, esEjemplo);
    const q = `&vista=actual&dias=${dias}`;
    contenido = (
      <>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <Filtro etiqueta="Período" actual={String(dias)} enlace={(v) => enlace({ dias: v === "30" ? undefined : v })}
            opciones={[{ valor: "7", label: "Últimos 7 días" }, { valor: "30", label: "Últimos 30 días" }]} />
          {!esEjemplo && <Descargas items={pestana === "resumen"
            ? [{ href: csv("indicadores", q), label: "Indicadores del período" }, { href: csv("canales", q), label: "Resultados por canal (SMS / QR)" },
               { href: csv("motivos", q), label: "Motivos de inasistencia" }, { href: csv("especialidad", q), label: "Resultados por especialidad" },
               { href: csv("contactos", q), label: "Intentos de contacto" }, { href: csv("diario", q), label: "Conteos diarios del período" }]
            : [{ href: csv("contactos", q), label: "Intentos de contacto" }, { href: csv("diario", q), label: "Conteos diarios del período" }]} />}
        </div>
        {pestana === "resumen" ? <VistaResumen datos={datos} dias={dias} /> : <VistaContactos datos={datos} dias={dias} />}
      </>
    );
  } else if (pestana === "historial") {
    const hoy = chileDateKey(new Date());
    const primerDato = esEjemplo ? ejemplo().filas[0]?.fecha : (await traerHistorial(db(), "1900-01-01", "1900-01-01")).primerDato;
    const { rango, desde, hasta } = rangoHistorial(sp, hoy, primerDato);
    const largo = Math.round((Date.parse(hasta) - Date.parse(desde)) / 86_400_000) + 1;
    const antDesde = sumarDias(desde, -largo);
    let todas: Fila[], cobertura: string | undefined, disponible = true;
    if (esEjemplo) { todas = ejemplo().filas.filter((f) => f.fecha >= antDesde && f.fecha <= hasta); cobertura = ejemplo().filas[0]?.fecha; }
    else { const x = await traerHistorial(db(), antDesde, hasta); todas = x.filas; cobertura = x.cobertura; disponible = x.disponible; }
    const filas = todas.filter((f) => f.fecha >= desde), anterior = todas.filter((f) => f.fecha < desde);
    const q = `&vista=historial&desde=${desde}&hasta=${hasta}`;
    contenido = (
      <>
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-3">
            <Filtro etiqueta="Período del historial" actual={rango} enlace={(v) => enlace({ rango: v === "90d" ? undefined : v, desde: undefined, hasta: undefined })}
              opciones={RANGOS_HISTORIAL.map((r) => ({ valor: r.valor, label: r.label }))} />
            <form method="get" action="/panel" className="flex flex-wrap items-end gap-2 rounded-2xl bg-white p-2 ring-1 ring-line">
              <input type="hidden" name="tab" value="historial" /><input type="hidden" name="rango" value="personalizado" />
              {esEjemplo && <input type="hidden" name="ejemplo" value="1" />}
              <label className="text-sm"><span className="block px-1 font-bold">Desde</span><input type="date" name="desde" defaultValue={desde} max={hoy} className="field py-1.5 text-sm" /></label>
              <label className="text-sm"><span className="block px-1 font-bold">Hasta</span><input type="date" name="hasta" defaultValue={hasta} max={hoy} className="field py-1.5 text-sm" /></label>
              <button className="btn-primary btn-sm">Ver rango</button>
            </form>
          </div>
          {!esEjemplo && <Descargas items={[
            { href: csv("indicadores", q), label: "Indicadores del período" }, { href: csv("comparacion", q), label: "Comparación con el período anterior" },
            { href: csv("mensual", q), label: "Evolución mensual" }, { href: csv("canales", q), label: "Resultados por canal (SMS / QR)" },
            { href: csv("motivos", q), label: "Motivos de inasistencia" }, { href: csv("especialidad", q), label: "Resultados por especialidad" },
            { href: csv("contactos", q), label: "Intentos de contacto" }, { href: csv("diario", q), label: "Historial diario (conteos)" }]} />}
        </div>
        <p className="mb-4 text-sm font-bold">Período: {fmtFecha(desde)} al {fmtFecha(hasta)}</p>
        <VistaHistorial filas={filas} anterior={anterior} desde={desde} hasta={hasta} cobertura={cobertura} disponible={disponible} esEjemplo={esEjemplo} />
      </>
    );
  } else {
    const datos = await cargarPeriodo(30, false);
    contenido = <VistaConfiguracion r={datos.r} ok={sp.ok} error={sp.error} />;
  }

  return (
    <div className="min-h-screen bg-mist">
      <Encabezado pestana={pestana} ejemplo={esEjemplo} enlace={enlace} />
      <main className="mx-auto max-w-6xl px-4 py-6 text-base sm:px-5 sm:py-8">
        {esEjemplo && (
          <div className="mb-6"><Advertencia><strong>Datos de ejemplo, no son pacientes reales.</strong> Se generan sólo en pantalla, no se guardan ni se mezclan con los datos reales. Los motivos siguen las proporciones de la encuesta del proyecto (n = 57).</Advertencia></div>
        )}
        {contenido}
      </main>
    </div>
  );
}
