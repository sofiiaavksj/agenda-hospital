import { CANAL_LABEL, RESULTADOS, ORDEN_RESULTADOS, mesDe, resumir, serie, sumarDias, diasEntre, type Fila, type Resumen } from "@/lib/estadisticas";
import { Columnas } from "@/components/panel/Graficos";
import { Advertencia, Indicador, Tarjeta, fmtPct, fmtFecha } from "./comun";
import { Canales, Introduccion, MotivosAcciones, TablaEspecialidad, Transporte } from "./VistaResumen";
import { DetalleContactos } from "./VistaContactos";

const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const etiquetaMes = (m: string) => `${MESES[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;

export const RANGOS_HISTORIAL = [
  { valor: "30d", label: "30 días", dias: 30 }, { valor: "90d", label: "90 días", dias: 90 }, { valor: "6m", label: "6 meses", dias: 182 },
  { valor: "1a", label: "1 año", dias: 365 }, { valor: "todo", label: "Desde el inicio", dias: 0 },
] as const;

/** Desde/hasta del filtro histórico (fechas de Chile, YYYY-MM-DD). */
export function rangoHistorial(sp: { rango?: string; desde?: string; hasta?: string }, hoy: string, primerDato?: string) {
  const fecha = (v?: string) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : undefined);
  if (sp.rango === "personalizado" && fecha(sp.desde) && fecha(sp.hasta)) {
    const [a, b] = [fecha(sp.desde)!, fecha(sp.hasta)!].sort();
    return { rango: "personalizado", desde: a, hasta: b > hoy ? hoy : b };
  }
  const r = RANGOS_HISTORIAL.find((x) => x.valor === sp.rango) ?? RANGOS_HISTORIAL[1];
  if (r.valor === "todo") return { rango: "todo", desde: primerDato ?? sumarDias(hoy, -29), hasta: hoy };
  return { rango: r.valor, desde: sumarDias(hoy, -(r.dias - 1)), hasta: hoy };
}

const conocido = (r: Resumen) => r.citas.asistio + r.citas.no_asistio + r.citas.aviso;
export function filasComparacion(a: Resumen, b: Resumen) {
  const consultas = (r: Resumen) => r.transporte.consultas + r.transporte.opciones.filter((o) => o.k.startsWith("sector:") || o.k === "direccion").reduce((s, o) => s + o.n, 0);
  return [
    { k: "Ingresos a la plataforma (visitas)", a: a.ingresos, b: b.ingresos },
    { k: "Recordatorios activados", a: a.activaciones, b: b.activaciones },
    { k: "Tasa de activación", a: a.tasaActivacion, b: b.tasaActivacion, pct: true },
    { k: "Citas transcurridas", a: a.citasTotal, b: b.citasTotal },
    { k: "Citas con resultado conocido", a: conocido(a), b: conocido(b) },
    { k: "Asistencias reportadas", a: a.citas.asistio, b: b.citas.asistio },
    { k: "Avisos anticipados de no asistencia", a: a.avisos.total, b: b.avisos.total },
    { k: "Avisos con 72 horas o más", a: a.avisos.con72, b: b.avisos.con72 },
    { k: "Inasistencias reportadas sin aviso", a: a.citas.no_asistio, b: b.citas.no_asistio },
    { k: "Tasa de respuesta a la encuesta", a: a.tasaRespuesta, b: b.tasaRespuesta, pct: true },
    { k: "Asistencia entre quienes respondieron", a: a.tasaAsistenciaInformada, b: b.tasaAsistenciaInformada, pct: true },
    { k: "Intentos de contacto", a: a.contactos.clics, b: b.contactos.clics },
    { k: "Consultas sobre cómo llegar", a: consultas(a), b: consultas(b) },
  ];
}

export function VistaHistorial({ filas, anterior, desde, hasta, cobertura, disponible, esEjemplo }: {
  filas: Fila[]; anterior: Fila[]; desde: string; hasta: string; cobertura?: string; disponible: boolean; esEjemplo: boolean;
}) {
  if (!disponible) {
    return <Advertencia>El historial aún no está activo: falta ejecutar la migración de diciembre en Supabase. Una vez ejecutada, la tarea programada empieza a guardar las estadísticas cada hora.</Advertencia>;
  }
  const r = resumir(filas);
  const rAnt = resumir(anterior);
  const largo = diasEntre(desde, hasta);
  const antDesde = sumarDias(desde, -largo), antHasta = sumarDias(desde, -1);
  const incompleto = !cobertura || desde < cobertura;

  const meses = (metrica: string, dim: (d: string) => string | null = (d) => d) =>
    [...serie(filas, metrica, mesDe, dim).entries()].sort(([a], [b]) => a.localeCompare(b)).map(([clave, m]) => ({ clave, valores: Object.fromEntries(m) }));
  const canalGrafico = (d: string) => (d === "sms" || d === "qr" ? d : "otro");
  const mensual = [...new Set(filas.map((f) => mesDe(f.fecha)))].sort().map((m) => ({ mes: m, r: resumir(filas.filter((f) => mesDe(f.fecha) === m)) }));

  return (
    <div className="space-y-6">
      <p className="text-sm text-ink-soft">
        {cobertura ? <>Historial completo disponible desde el <strong>{fmtFecha(cobertura)}</strong>. </> : <>El historial todavía no tiene días consolidados. </>}
        Se guardan sólo conteos agregados por día, sin nombres, contactos, direcciones ni comentarios.
      </p>
      {incompleto && !esEjemplo && (
        <Advertencia>El período elegido comienza antes del inicio del historial{cobertura ? ` (${fmtFecha(cobertura)})` : ""}: los días anteriores no tienen información completa y no se reconstruyen.</Advertencia>
      )}
      <Introduccion r={r} periodo={`entre el ${fmtFecha(desde)} y el ${fmtFecha(hasta)}`} />
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Ingresos acumulados" valor={String(r.ingresos)} detalle="visitas distintas" />
        <Indicador titulo="Recordatorios activados" valor={String(r.activaciones)} detalle={`tasa de activación ${fmtPct(r.tasaActivacion)}`} />
        <Indicador titulo="Citas transcurridas" valor={String(r.citasTotal)} detalle={`${conocido(r)} con resultado conocido`} />
        <Indicador titulo="Intentos de contacto" valor={String(r.contactos.clics)} detalle={`${r.avisos.total} avisos anticipados (${r.avisos.con72} con 72 h o más)`} />
      </dl>

      <Tarjeta titulo="Comparación con el período anterior" nota={`Período anterior de igual duración: ${fmtFecha(antDesde)} al ${fmtFecha(antHasta)}.${cobertura && antDesde < cobertura ? " Ese período no tiene cobertura completa: compare con cuidado." : ""}`}>
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] text-sm">
            <thead><tr className="border-b border-line text-left text-ink-soft"><th className="py-2 pr-3">Indicador</th><th className="py-2 pr-3 text-right">Período elegido</th><th className="py-2 pr-3 text-right">Período anterior</th><th className="py-2 text-right">Diferencia</th></tr></thead>
            <tbody>
              {filasComparacion(r, rAnt).map((f) => {
                const fmt = (v: number | null) => (f.pct ? fmtPct(v) : String(v ?? 0));
                const dif = f.a === null || f.b === null ? null : (f.a as number) - (f.b as number);
                return (
                  <tr key={f.k} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3 font-bold">{f.k}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{fmt(f.a)}</td>
                    <td className="py-2 pr-3 text-right tabular-nums">{fmt(f.b)}</td>
                    <td className="py-2 text-right tabular-nums">{dif === null ? "—" : f.pct ? `${dif >= 0 ? "+" : ""}${Math.round(dif * 100)} puntos` : `${dif >= 0 ? "+" : ""}${dif}`}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </Tarjeta>

      <div className="grid gap-6 lg:grid-cols-2">
        <Tarjeta titulo="Ingresos por canal, por mes">
          <Columnas titulo="Ingresos por canal y mes" grupos={meses("ingresos", canalGrafico)}
            series={[{ clave: "sms", label: CANAL_LABEL.sms, color: "#1450C8" }, { clave: "qr", label: CANAL_LABEL.qr, color: "#E8A500" }, { clave: "otro", label: "Otros ingresos", color: "#9AA5B8" }]} />
        </Tarjeta>
        <Tarjeta titulo="Resultado de las citas, por mes">
          <Columnas titulo="Resultado de las citas por mes" grupos={meses("citas")}
            series={ORDEN_RESULTADOS.map((k) => ({ clave: k, label: RESULTADOS[k].label, color: RESULTADOS[k].color }))} />
        </Tarjeta>
      </div>

      <Tarjeta titulo="Evolución mensual">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[760px] text-sm">
            <thead><tr className="border-b border-line text-left text-ink-soft">
              <th className="py-2 pr-3">Mes</th><th className="py-2 pr-3 text-right">Ingresos</th><th className="py-2 pr-3 text-right">Activados</th><th className="py-2 pr-3 text-right">Tasa de activación</th>
              <th className="py-2 pr-3 text-right">Citas</th><th className="py-2 pr-3 text-right">Asistió</th><th className="py-2 pr-3 text-right">Avisó</th><th className="py-2 pr-3 text-right">No asistió</th><th className="py-2 pr-3 text-right">Sin respuesta</th><th className="py-2 text-right">Contactos</th>
            </tr></thead>
            <tbody>
              {mensual.map(({ mes, r: m }) => (
                <tr key={mes} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 font-bold">{etiquetaMes(mes)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{m.ingresos}</td><td className="py-2 pr-3 text-right tabular-nums">{m.activaciones}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{fmtPct(m.tasaActivacion)}</td><td className="py-2 pr-3 text-right tabular-nums">{m.citasTotal}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{m.citas.asistio}</td><td className="py-2 pr-3 text-right tabular-nums">{m.citas.aviso}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{m.citas.no_asistio}</td><td className="py-2 pr-3 text-right tabular-nums">{m.citas.sin_respuesta}</td>
                  <td className="py-2 text-right tabular-nums">{m.contactos.clics}</td>
                </tr>
              ))}
              <tr className="font-bold"><td className="py-2 pr-3">Total</td><td className="py-2 pr-3 text-right">{r.ingresos}</td><td className="py-2 pr-3 text-right">{r.activaciones}</td><td className="py-2 pr-3 text-right">{fmtPct(r.tasaActivacion)}</td><td className="py-2 pr-3 text-right">{r.citasTotal}</td><td className="py-2 pr-3 text-right">{r.citas.asistio}</td><td className="py-2 pr-3 text-right">{r.citas.aviso}</td><td className="py-2 pr-3 text-right">{r.citas.no_asistio}</td><td className="py-2 pr-3 text-right">{r.citas.sin_respuesta}</td><td className="py-2 text-right">{r.contactos.clics}</td></tr>
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-sm text-ink-soft">Las tasas de cada período se recalculan desde los conteos; no se promedian porcentajes.</p>
      </Tarjeta>

      <Canales r={r} />
      <MotivosAcciones r={r} proteger />
      <TablaEspecialidad r={r} proteger />
      <h2 className="pt-4 text-xl font-bold">Intentos de contacto</h2>
      <DetalleContactos r={r} filas={filas} agrupar={mesDe} proteger />
      <h2 className="pt-4 text-xl font-bold">Transporte</h2>
      <Transporte filas={filas} r={r} agrupar={mesDe} />
    </div>
  );
}
