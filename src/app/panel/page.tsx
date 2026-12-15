import { Advertencia, Encabezado, cargarPeriodo, exigirSesion, fmtFecha } from "./comun";
import { Comentarios, Contactos, Desplegable, Motivos, Principales, ResultadosCitas, TablaEspecialidad, Transporte, Utilizacion } from "./Bloques";
import { Funcionamiento } from "./VistaConfiguracion";

export const metadata = { title: "Panel del hospital", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Panel ejecutivo: una sola página con los resultados de los últimos 7, 15 o 30 días. */
export default async function Panel(props: { searchParams: Promise<{ dias?: string; ejemplo?: string }> }) {
  await exigirSesion(); // sin sesión válida, a la página de ingreso (verificado en el servidor)
  const sp = await props.searchParams;
  const dias = sp.dias === "7" ? 7 : sp.dias === "15" ? 15 : 30;
  const esEjemplo = sp.ejemplo === "1";
  const enlace = (c: Record<string, string | undefined>) => {
    const todo = { dias: dias === 30 ? undefined : String(dias), ejemplo: esEjemplo ? "1" : undefined, ...c };
    const p = new URLSearchParams(Object.entries(todo).filter(([, v]) => v) as [string, string][]);
    return `/panel${p.size ? `?${p}` : ""}`;
  };
  const d = await cargarPeriodo(dias, esEjemplo);
  const { r } = d;

  return (
    <div className="min-h-screen bg-mist">
      <Encabezado dias={dias} ejemplo={esEjemplo} enlace={enlace} />
      <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 text-base sm:px-5 sm:py-8">
        {esEjemplo && <Advertencia><strong>Datos de ejemplo, no son pacientes reales.</strong> Se generan sólo en pantalla y nunca se mezclan con los datos reales.</Advertencia>}
        {d.faltantes.length > 0 && <Advertencia>Falta ejecutar la actualización de la base de datos en Supabase: aún no se registran {d.faltantes.join(", ")}.</Advertencia>}
        <div>
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">Últimos {dias} días</h1>
          <p className="text-ink-soft">Del {fmtFecha(d.desde)} al {fmtFecha(d.hasta)}. Sólo personas que usaron la plataforma; no representa a todos los pacientes del hospital.</p>
        </div>
        <Principales r={r} />
        <Utilizacion r={r} filas={d.filas} desde={d.desde} hasta={d.hasta} />
        <ResultadosCitas r={r} />
        <Motivos r={r} />
        <Contactos r={r} />
        <Transporte r={r} />
        <div className="space-y-3 pt-2">
          <Desplegable titulo="Detalle por especialidad médica"><TablaEspecialidad r={r} /></Desplegable>
          <Desplegable titulo="Comentarios de los pacientes"><Comentarios recs={d.recs} /></Desplegable>
          <Desplegable titulo="Funcionamiento técnico de los recordatorios"><Funcionamiento r={r} esEjemplo={esEjemplo} /></Desplegable>
        </div>
        <p className="border-t border-line pt-4 text-sm text-ink-soft">
          Los registros se conservan durante 30 días. Se recomienda descargar periódicamente las estadísticas para realizar comparaciones históricas.
        </p>
      </main>
    </div>
  );
}
