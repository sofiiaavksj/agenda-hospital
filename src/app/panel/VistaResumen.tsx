import { ORIGENES } from "@/data/transporte";
import { RESULTADOS, ORDEN_RESULTADOS, CANAL_LABEL, MIN_CONCLUSION, MIN_DESGLOSE, serie, lunesDe, limpiarComentario, type Fila, type Resumen, type RecCrudo } from "@/lib/estadisticas";
import { MOTIVOS, esMotivo, type Motivo } from "@/lib/motivos";
import { BarrasH, Columnas, Embudo } from "@/components/panel/Graficos";
import { Advertencia, Indicador, Tarjeta, fmtPct, fmtFecha } from "./comun";

const NOMBRE_SECTOR: Record<string, string> = { direccion: "Dirección escrita", ...Object.fromEntries(ORIGENES.map((o) => [o.id, o.nombre])) };
export const OPCION_LABEL: Record<string, string> = {
  google_maps: "Ruta en Google Maps", google_maps_ubicacion: "Google Maps desde la ubicación actual", moovit: "Moovit",
  ubicate: "Colectivos en vivo (Ubícate)", uber: "Uber", direccion: "Búsqueda de dirección",
};

/** Indicadores principales: comunes al resumen y al historial. */
export function Indicadores({ r }: { r: Resumen }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Indicador titulo="Ingresos a la plataforma" valor={String(r.ingresos)} detalle="visitas distintas (sesiones)" />
      <Indicador titulo="Recordatorios activados" valor={String(r.activaciones)} detalle={`${r.sesionesActivaron} en la misma visita de ingreso`} />
      <Indicador titulo="Tasa de activación" valor={fmtPct(r.tasaActivacion)} detalle={`${r.sesionesActivaron} de ${r.ingresos} visitas activaron`} />
      <Indicador titulo="Citas transcurridas" valor={String(r.citasTotal)} detalle="de personas con recordatorio" />
      <Indicador titulo="Avisos anticipados de no asistencia" valor={String(r.avisos.total)} tono="aviso" detalle={`${r.avisos.con72} con 72 horas o más; ${r.avisos.menos72} con menos`} />
      <Indicador titulo="Inasistencias reportadas sin aviso" valor={String(r.citas.no_asistio)} tono="alerta" detalle="informadas en la encuesta posterior" />
      <Indicador titulo="Tasa de respuesta a la encuesta" valor={fmtPct(r.tasaRespuesta)} detalle={`${r.respondieron} de ${r.encuestables} citas sin aviso previo`} />
      <Indicador titulo="Intentos de contacto" valor={String(r.contactos.clics)} detalle={`clics en «Llamar», ${r.contactos.sesiones} visitas distintas`} />
    </dl>
  );
}

/** Conclusión del período, sin generalizar más allá de los datos disponibles. */
export function Introduccion({ r, periodo }: { r: Resumen; periodo: string }) {
  const conocido = r.citas.asistio + r.citas.no_asistio + r.citas.aviso;
  if (r.ingresos === 0 && r.activaciones === 0 && r.citasTotal === 0) {
    return <p className="text-xl">Aún no hay registros {periodo}.</p>;
  }
  return (
    <div className="space-y-2">
      <p className="max-w-4xl text-xl leading-snug sm:text-2xl">
        {periodo.charAt(0).toUpperCase() + periodo.slice(1)} hubo <strong>{r.ingresos}</strong> visitas a la plataforma y se activaron <strong>{r.activaciones}</strong> recordatorios.
        {r.citasTotal > 0 && <> Ocurrieron <strong>{r.citasTotal}</strong> citas con recordatorio y se conoce el resultado de <strong>{conocido}</strong> ({fmtPct(conocido / r.citasTotal)}).</>}
      </p>
      <p className="max-w-4xl text-sm text-ink-soft">
        Los resultados corresponden sólo a personas que usaron la plataforma y respondieron. No representan a todos los pacientes del hospital.
      </p>
    </div>
  );
}

export function ResultadoCitas({ r, filas, agrupar }: { r: Resumen; filas: Fila[]; agrupar: (f: string) => string }) {
  const grupos = [...serie(filas, "citas", agrupar, (d) => d).entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([clave, m]) => ({ clave, valores: Object.fromEntries(m) }));
  return (
    <div className="grid gap-6 lg:grid-cols-5">
      <Tarjeta titulo="Resultado de las citas transcurridas" className="lg:col-span-2" nota={`${r.citasTotal} citas. Cada cita cuenta en una sola categoría.`}>
        <BarrasH total={r.citasTotal} items={ORDEN_RESULTADOS.map((k) => ({ label: RESULTADOS[k].label, n: r.citas[k] }))} />
        <div className="mt-5 rounded-xl bg-azul-soft p-4">
          <p className="text-sm font-bold text-ink-soft">Asistencia entre quienes respondieron la encuesta</p>
          <p className="mt-1 text-3xl font-bold text-azul-dark">{fmtPct(r.tasaAsistenciaInformada)}</p>
          <p className="text-sm">{r.citas.asistio} asistieron de {r.respondieron} respuestas. No incluye a quienes avisaron antes ni a quienes no respondieron.</p>
        </div>
        {r.respondieron < MIN_CONCLUSION && (
          <div className="mt-3"><Advertencia>Hay sólo {r.respondieron} respuestas: no alcanzan para sacar conclusiones sobre la asistencia.</Advertencia></div>
        )}
        <p className="mt-3 text-sm text-ink-soft">
          «Avisó que no asistiría» es un aviso registrado en esta plataforma. No equivale a una cancelación gestionada por el hospital: la plataforma no puede saber si la persona además llamó.
        </p>
      </Tarjeta>
      <Tarjeta titulo="Citas por semana" className="lg:col-span-3" nota="Según la fecha de la cita.">
        <Columnas titulo="Resultado de las citas por período" grupos={grupos}
          series={ORDEN_RESULTADOS.map((k) => ({ clave: k, label: RESULTADOS[k].label, color: RESULTADOS[k].color }))} />
      </Tarjeta>
    </div>
  );
}

export function Canales({ r }: { r: Resumen }) {
  const filas = r.canales.filter((c) => c.canal !== "sitio-hospital" || c.ingresos > 0 || c.activaciones > 0);
  return (
    <Tarjeta titulo="Canales de acceso: SMS y código QR"
      nota="Las tasas se calculan con visitas (sesiones) y activaciones de la misma visita, en el mismo período: las visitas repetidas de una persona no las distorsionan.">
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead><tr className="border-b border-line text-left text-ink-soft">
              <th className="py-2 pr-3">Canal</th><th className="py-2 pr-3 text-right">Visitas</th><th className="py-2 pr-3 text-right">Iniciaron formulario</th>
              <th className="py-2 pr-3 text-right">Activaron</th><th className="py-2 pr-3 text-right">Tasa</th><th className="py-2 text-right">Intentos de contacto</th>
            </tr></thead>
            <tbody>
              {filas.map((c) => (
                <tr key={c.canal} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 font-bold">{c.label}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{c.ingresos}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{c.formularios}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{c.sesionesActivaron}</td>
                  <td className="whitespace-nowrap py-2 pr-3 text-right font-bold tabular-nums">{fmtPct(c.tasaActivacion)}</td>
                  <td className="py-2 text-right tabular-nums">{c.contactos}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-3 text-sm text-ink-soft">Recordatorios activados por canal (incluye activaciones sin visita registrada): {filas.map((c) => `${c.label} ${c.activaciones}`).join("; ")}.</p>
        </div>
        <div>
          <p className="mb-3 text-sm font-bold">¿Qué canal lleva más a activar un recordatorio?</p>
          <BarrasH items={filas.filter((c) => c.ingresos > 0).map((c) => ({ label: c.label, n: Math.round((c.tasaActivacion ?? 0) * 100), texto: `${fmtPct(c.tasaActivacion)} (${c.sesionesActivaron} de ${c.ingresos})` }))}
            vacio="Aún no hay visitas registradas por canal." />
          {filas.some((c) => c.ingresos > 0 && c.ingresos < MIN_CONCLUSION) && (
            <div className="mt-3"><Advertencia>Algún canal tiene menos de {MIN_CONCLUSION} visitas: la comparación todavía no es concluyente.</Advertencia></div>
          )}
        </div>
      </div>
    </Tarjeta>
  );
}

export function EmbudoUso({ r }: { r: Resumen }) {
  const conocido = r.citas.asistio + r.citas.no_asistio + r.citas.aviso;
  return (
    <Tarjeta titulo="Embudo de utilización" nota="Muestra en qué etapa se detienen las personas.">
      <Embudo etapas={[
        { label: "Ingreso a la plataforma", n: r.ingresos },
        { label: "Inicio del formulario", n: r.formularios },
        { label: "Activación del recordatorio", n: r.sesionesActivaron },
        { label: "Seguimiento de la cita (citas transcurridas)", n: r.citasTotal, nota: "Desde aquí se cuentan las citas ocurridas en el período: pueden venir de recordatorios activados antes." },
        { label: "Resultado informado (respuesta o aviso)", n: conocido },
      ]} />
    </Tarjeta>
  );
}

export function MotivosAcciones({ r, proteger = false }: { r: Resumen; proteger?: boolean }) {
  const conAccion = r.motivos.filter((m) => m.n >= MIN_DESGLOSE).slice(0, 4);
  const valor = (n: number) => (proteger && n > 0 && n < MIN_DESGLOSE ? "menos de 3" : String(n));
  return (
    <Tarjeta titulo="Motivos de inasistencia y acciones sugeridas"
      nota={`${r.totalMotivos} respuestas con motivo: avisos antes de la cita y respuestas posteriores de quienes no asistieron.`}>
      {r.totalMotivos > 0 && r.totalMotivos < MIN_CONCLUSION && (
        <div className="mb-4"><Advertencia>Hay sólo {r.totalMotivos} respuestas con motivo: no alcanzan para establecer conclusiones generales.</Advertencia></div>
      )}
      {r.motivos.length === 0 ? <p className="text-ink-soft">Sin respuestas con motivo en este período.</p> : (
        <div className="grid gap-x-10 gap-y-6 lg:grid-cols-2">
          <BarrasH total={r.totalMotivos} items={r.motivos.map((m) => ({
            label: m.label, n: m.n,
            texto: proteger && m.n < MIN_DESGLOSE ? "menos de 3" : m.n === 1 ? "1 respuesta" : `${m.n} (${fmtPct(m.n / r.totalMotivos)})`,
            detalle: `Antes de la cita: ${valor(m.antes)}. Después de la cita: ${valor(m.despues)}.${m.n === 1 ? " Una sola respuesta no indica una tendencia." : ""}`,
          }))} />
          <div>
            <h3 className="mb-3 font-bold">Acciones sugeridas para las barreras más informadas</h3>
            {conAccion.length === 0 ? <p className="text-sm text-ink-soft">Se sugerirán acciones cuando un motivo reúna al menos {MIN_DESGLOSE} respuestas.</p> : (
              <ol className="space-y-3">
                {conAccion.map((m, i) => (
                  <li key={m.motivo} className="flex gap-3 rounded-xl bg-azul-soft p-3">
                    <span className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-azul-dark text-sm font-bold text-white">{i + 1}</span>
                    <div><p className="font-bold">{m.label} <span className="font-normal text-ink-soft">({m.n} respuestas)</span></p><p className="text-sm">{m.accion}</p></div>
                  </li>
                ))}
              </ol>
            )}
          </div>
        </div>
      )}
    </Tarjeta>
  );
}

export function TablaEspecialidad({ r, proteger = false }: { r: Resumen; proteger?: boolean }) {
  const v = (n: number) => (proteger && n > 0 && n < MIN_DESGLOSE ? "<3" : String(n));
  return (
    <Tarjeta titulo="Resultados por especialidad"
      nota="Los nombres se unifican (mayúsculas, tildes y espacios). «Sin respuesta» no significa que la persona asistió.">
      {r.especialidades.length === 0 ? <p className="text-ink-soft">Sin citas transcurridas en este período.</p> : (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead><tr className="border-b border-line text-left text-ink-soft">
              <th className="py-2 pr-3">Especialidad</th><th className="py-2 pr-3 text-right">Citas registradas</th><th className="py-2 pr-3 text-right">Asistencias reportadas</th>
              <th className="py-2 pr-3 text-right">Avisos anticipados</th><th className="py-2 pr-3 text-right">Inasistencias reportadas</th><th className="py-2 pr-3 text-right">Sin respuesta</th><th className="py-2">Motivo principal</th>
            </tr></thead>
            <tbody>
              {r.especialidades.slice(0, 15).map((e) => (
                <tr key={e.nombre} className="border-b border-line last:border-0">
                  <td className="py-2 pr-3 font-bold">{e.nombre}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{v(e.citas)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{v(e.asistio)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{v(e.aviso)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{v(e.no_asistio)}</td>
                  <td className="py-2 pr-3 text-right tabular-nums">{v(e.sin_respuesta)}</td>
                  <td className="py-2 text-ink-soft">{e.motivoPrincipal ?? "Información insuficiente"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {proteger && <p className="mt-2 text-sm text-ink-soft">«&lt;3»: entre 1 y 2 registros, se ocultan para no identificar pacientes.</p>}
        </div>
      )}
    </Tarjeta>
  );
}

export function Transporte({ filas, r, agrupar }: { filas: Fila[]; r: Resumen; agrupar: (f: string) => string }) {
  // Búsquedas de ruta: páginas de sector o dirección (servidor) + sectores elegidos en el buscador.
  const sectores = new Map<string, number>();
  for (const o of r.transporte.porOrigen) sectores.set(o.k, (sectores.get(o.k) ?? 0) + o.n);
  for (const o of r.transporte.opciones) {
    if (o.k.startsWith("sector:")) sectores.set(o.k.slice(7), (sectores.get(o.k.slice(7)) ?? 0) + o.n);
    if (o.k === "direccion") sectores.set("direccion", (sectores.get("direccion") ?? 0) + o.n);
  }
  const consultas = [...sectores.values()].reduce((a, b) => a + b, 0);
  const opciones = r.transporte.opciones.filter((o) => !o.k.startsWith("sector:") && o.k !== "direccion");
  const evolucion = new Map<string, number>();
  for (const f of filas) if (f.metrica === "transporte" || (f.metrica === "transporte_opcion" && (f.dimension.startsWith("sector:") || f.dimension === "direccion"))) {
    evolucion.set(agrupar(f.fecha), (evolucion.get(agrupar(f.fecha)) ?? 0) + f.valor);
  }
  return (
    <div className="grid gap-6 lg:grid-cols-3">
      <Tarjeta titulo="Consultas sobre cómo llegar" nota="No se guardan direcciones particulares: sólo el sector o que se buscó una dirección.">
        <p className="text-4xl font-bold text-azul-dark">{consultas}</p>
        <p className="mb-4 text-sm text-ink-soft">búsquedas de ruta en el período</p>
        <Columnas titulo="Consultas de transporte por período"
          grupos={[...evolucion.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([clave, n]) => ({ clave, valores: { n } }))}
          series={[{ clave: "n", label: "Consultas", color: "#1450C8" }]} />
      </Tarjeta>
      <Tarjeta titulo="Sectores de origen más consultados">
        <BarrasH total={consultas} items={[...sectores.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([k, n]) => ({ label: NOMBRE_SECTOR[k] ?? k, n }))} />
      </Tarjeta>
      <Tarjeta titulo="Opciones de orientación más usadas">
        <BarrasH total={opciones.reduce((s, o) => s + o.n, 0)} items={opciones.map((o) => ({ label: OPCION_LABEL[o.k] ?? o.k, n: o.n }))} />
      </Tarjeta>
    </div>
  );
}

export function Comentarios({ recs }: { recs: RecCrudo[] }) {
  const lista = recs.filter((x) => x.motivo_comentario && esMotivo(x.motivo))
    .sort((a, b) => b.cita_en.localeCompare(a.cita_en)).slice(0, 8)
    .map((x) => ({ motivo: MOTIVOS[x.motivo as Motivo], texto: limpiarComentario(x.motivo_comentario!), cuando: x.no_asistira_en ? "avisó antes" : "no asistió" }));
  return (
    <Tarjeta titulo="Lo que dicen los pacientes" nota="Comentarios opcionales. Se ocultan teléfonos, correos y RUT; no se muestra quién los escribió y no se guardan en el historial.">
      {lista.length === 0 ? <p className="text-ink-soft">Sin comentarios en este período.</p> : (
        <ul className="space-y-3">
          {lista.map((c, i) => (
            <li key={i} className="border-l-4 border-sol pl-3">
              <p>“{c.texto}”</p>
              <p className="text-sm text-ink-soft">{c.motivo}; {c.cuando}</p>
            </li>
          ))}
        </ul>
      )}
    </Tarjeta>
  );
}

export function VistaResumen({ datos, dias }: { datos: { filas: Fila[]; r: Resumen; recs: RecCrudo[]; desde: string; hasta: string; faltantes: string[] }; dias: number }) {
  const { filas, r, recs, desde, hasta } = datos;
  const agrupar = dias <= 7 ? (f: string) => f : lunesDe;
  return (
    <div className="space-y-6">
      <Introduccion r={r} periodo={`en los últimos ${dias} días (${fmtFecha(desde)} al ${fmtFecha(hasta)})`} />
      {datos.faltantes.length > 0 && (
        <Advertencia>Falta ejecutar la migración de diciembre en Supabase: aún no se registran {datos.faltantes.join(", ")}. El resto del panel funciona con los datos disponibles.</Advertencia>
      )}
      <Indicadores r={r} />
      <Canales r={r} />
      <div className="grid gap-6 lg:grid-cols-2">
        <EmbudoUso r={r} />
        <Comentarios recs={recs} />
      </div>
      <ResultadoCitas r={r} filas={filas} agrupar={agrupar} />
      <MotivosAcciones r={r} />
      <TablaEspecialidad r={r} />
      <h2 className="pt-4 text-xl font-bold">Transporte</h2>
      <Transporte filas={filas} r={r} agrupar={agrupar} />
      <p className="text-sm text-ink-soft">Canales: {Object.values(CANAL_LABEL).join(", ")}. Los datos individuales se borran 30 días después de cada cita; el historial conserva sólo conteos.</p>
    </div>
  );
}
