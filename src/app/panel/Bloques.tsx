import { ORIGENES } from "@/data/transporte";
import { formatoTelefono } from "@/data/contactos";
import { RESULTADOS, ORDEN_RESULTADOS, MIN_CONCLUSION, MIN_DESGLOSE, serie, sumarDias, limpiarComentario, type Fila, type Resumen, type RecCrudo } from "@/lib/estadisticas";
import { MOTIVOS, esMotivo, type Motivo } from "@/lib/motivos";
import { BarrasH, Dona, Lineas } from "@/components/panel/Graficos";
import { Advertencia, Indicador, fmtPct } from "./comun";

export const NOMBRE_SECTOR: Record<string, string> = { direccion: "Dirección escrita (no se guarda)", ...Object.fromEntries(ORIGENES.map((o) => [o.id, o.nombre])) };
export const OPCION_LABEL: Record<string, string> = {
  google_maps: "Ruta en Google Maps", google_maps_ubicacion: "Google Maps desde la ubicación actual", moovit: "Moovit",
  ubicate: "Colectivos en vivo (Ubícate)", uber: "Uber",
};
export const NECESIDAD_LABEL: Record<string, string> = { cancelar: "Cancelar su hora", cambiar: "Cambiar su hora", consultar: "Consultar", sin_indicar: "No indicó (llamó directamente)" };

/** Bloque visual del panel: título breve, contenido y nota opcional al pie. */
export function Bloque({ titulo, children, nota }: { titulo: string; children: React.ReactNode; nota?: React.ReactNode }) {
  return (
    <section className="min-w-0 rounded-2xl border border-line bg-white p-5 sm:p-6">
      <h2 className="text-xl font-bold">{titulo}</h2>
      <div className="mt-5">{children}</div>
      {nota && <p className="mt-5 text-sm text-ink-soft">{nota}</p>}
    </section>
  );
}

function Cifra({ valor, label }: { valor: string; label: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <p className="text-3xl font-bold tabular-nums tracking-tight text-azul-dark">{valor}</p>
      <p className="text-sm text-ink-soft">{label}</p>
    </div>
  );
}

/** Los cuatro indicadores principales. */
export function Principales({ r }: { r: Resumen }) {
  return (
    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <Indicador titulo="Ingresos a la plataforma" valor={String(r.ingresos)} detalle="visitas distintas" />
      <Indicador titulo="Recordatorios activados" valor={String(r.activaciones)} detalle="en el período" />
      <Indicador titulo="Avisos anticipados de no asistencia" valor={String(r.avisos.total)} tono="aviso" detalle="registrados en la plataforma" />
      <Indicador titulo="Intentos de contacto" valor={String(r.contactos.clics)} detalle="clics en «Llamar»" />
    </dl>
  );
}

/** Días del período, para que el gráfico muestre también los días sin registros. */
export function diasDelPeriodo(desde: string, hasta: string) {
  const out: string[] = [];
  for (let d = desde; d <= hasta; d = sumarDias(d, 1)) out.push(d);
  return out;
}

export function Utilizacion({ r, filas, desde, hasta }: { r: Resumen; filas: Fila[]; desde: string; hasta: string }) {
  const dias = diasDelPeriodo(desde, hasta);
  const porDia = (m: string) => { const s = serie(filas, m, (f) => f); return dias.map((d) => [...(s.get(d)?.values() ?? [])].reduce((a, b) => a + b, 0)); };
  const canales = r.canales.filter((c) => c.canal === "sms" || c.canal === "qr" || c.ingresos > 0 || c.activaciones > 0);
  return (
    <Bloque titulo="Utilización de la plataforma"
      nota="La tasa de activación compara visitas y activaciones de la misma visita, en el mismo período: si una persona entra varias veces, no se distorsiona.">
      <div className="grid gap-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Lineas dias={dias} series={[
            { label: "Ingresos", color: "#1450C8", valores: porDia("ingresos") },
            { label: "Recordatorios activados", color: "#E8A500", valores: porDia("activaciones") },
          ]} />
        </div>
        <div className="space-y-5 lg:col-span-2">
          <Cifra valor={fmtPct(r.tasaActivacion)} label={<>tasa de activación: {r.sesionesActivaron} de {r.ingresos} visitas activaron un recordatorio</>} />
          <div className="space-y-3">
            <p className="text-sm font-bold">SMS prellenado y código QR</p>
            {canales.map((c) => (
              <div key={c.canal} className="rounded-xl bg-mist p-3">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-bold">{c.label}</span>
                  <span className="whitespace-nowrap text-sm tabular-nums"><strong>{fmtPct(c.tasaActivacion)}</strong> de activación</span>
                </div>
                <div className="mt-1.5 h-2.5 rounded-r bg-white"><div className="h-2.5 rounded-r bg-azul" style={{ width: `${Math.round((c.tasaActivacion ?? 0) * 100)}%` }} /></div>
                <p className="mt-1.5 text-sm text-ink-soft">{c.ingresos} ingresos; {c.activaciones} recordatorios activados</p>
              </div>
            ))}
            {canales.some((c) => c.ingresos > 0 && c.ingresos < MIN_CONCLUSION) && (
              <Advertencia>Algún canal tiene menos de {MIN_CONCLUSION} ingresos: la comparación aún no es concluyente.</Advertencia>
            )}
          </div>
        </div>
      </div>
    </Bloque>
  );
}

export function ResultadosCitas({ r }: { r: Resumen }) {
  return (
    <Bloque titulo="Resultados de las citas"
      nota="Las citas sin respuesta no se cuentan como asistencias ni como inasistencias. Un aviso en la plataforma no equivale a una cancelación gestionada por el hospital.">
      <div className="grid gap-8 lg:grid-cols-5">
        <div className="lg:col-span-3">
          <Dona centro={String(r.citasTotal)} subtitulo="citas"
            partes={ORDEN_RESULTADOS.map((k) => ({ label: RESULTADOS[k].label, n: r.citas[k], color: RESULTADOS[k].color }))} />
        </div>
        <div className="grid grid-cols-2 gap-5 lg:col-span-2 lg:grid-cols-1">
          <Cifra valor={fmtPct(r.tasaRespuesta)} label={<>tasa de respuesta: {r.respondieron} de {r.encuestables} citas sin aviso previo respondieron si asistieron</>} />
          <Cifra valor={String(r.avisos.con72)} label={<>avisos con al menos 72 horas de anticipación, de {r.avisos.total} avisos registrados</>} />
        </div>
      </div>
      {r.respondieron < MIN_CONCLUSION && (
        <div className="mt-5"><Advertencia>Hay pocas respuestas ({r.respondieron}): todavía no permiten sacar conclusiones sobre la asistencia.</Advertencia></div>
      )}
    </Bloque>
  );
}

export function Motivos({ r }: { r: Resumen }) {
  const conAccion = r.motivos.filter((m) => m.n >= MIN_DESGLOSE).slice(0, 3);
  return (
    <Bloque titulo="Motivos de inasistencia" nota={`${r.totalMotivos} respuestas con motivo, entre avisos antes de la cita y respuestas posteriores de quienes no asistieron.`}>
      {r.totalMotivos > 0 && r.totalMotivos < MIN_CONCLUSION && (
        <div className="mb-5"><Advertencia>Hay pocas respuestas ({r.totalMotivos}): no es posible establecer tendencias.</Advertencia></div>
      )}
      {r.motivos.length === 0 ? <p className="text-ink-soft">Sin respuestas con motivo en este período.</p> : (
        <div className="grid gap-8 lg:grid-cols-2">
          <BarrasH total={r.totalMotivos} items={r.motivos.map((m) => ({ label: m.label, n: m.n, texto: `${m.n} (${fmtPct(m.n / r.totalMotivos)})` }))} />
          <div>
            <h3 className="mb-3 font-bold">Posibles acciones de mejora</h3>
            {conAccion.length === 0 ? <p className="text-sm text-ink-soft">Se sugerirán acciones cuando un motivo reúna al menos {MIN_DESGLOSE} respuestas.</p> : (
              <ul className="space-y-3">
                {conAccion.map((m) => (
                  <li key={m.motivo} className="rounded-xl bg-azul-soft p-3">
                    <p className="font-bold">{m.label}</p><p className="text-sm">{m.accion}</p>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}
    </Bloque>
  );
}

export function Contactos({ r }: { r: Resumen }) {
  const c = r.contactos;
  return (
    <Bloque titulo="Intentos de contacto" nota="Se registran los clics en los botones «Llamar»; no se sabe si la llamada se realizó, fue contestada o se resolvió.">
      <div className="mb-6 grid grid-cols-2 gap-5 sm:max-w-md">
        <Cifra valor={String(c.clics)} label="clics en los botones de llamada" />
        <Cifra valor={String(c.sesiones)} label="visitas distintas intentaron llamar" />
      </div>
      <div className="grid gap-8 lg:grid-cols-2">
        <div>
          <h3 className="mb-3 font-bold">Servicios más solicitados</h3>
          <BarrasH total={c.clics} items={c.porServicio.slice(0, 6).map((x) => ({ label: x.k, n: x.n }))} />
        </div>
        <div className="space-y-6">
          <div>
            <h3 className="mb-2 font-bold">Números más usados</h3>
            {c.porNumero.length === 0 ? <p className="text-ink-soft">Sin registros en este período.</p> : (
              <ul className="divide-y divide-line text-sm">
                {c.porNumero.slice(0, 5).map((x) => { const [n, s] = x.k.split("|"); return (
                  <li key={x.k} className="flex justify-between gap-3 py-1.5"><span><strong>{formatoTelefono(n)}</strong> <span className="text-ink-soft">{s}</span></span><span className="tabular-nums">{x.n}</span></li>
                ); })}
              </ul>
            )}
          </div>
          {c.porNecesidad.some((x) => x.k !== "sin_indicar") && (
            <div>
              <h3 className="mb-3 font-bold">Motivo de contacto, cuando se indicó</h3>
              <BarrasH total={c.clics} items={c.porNecesidad.map((x) => ({ label: NECESIDAD_LABEL[x.k] ?? x.k, n: x.n }))} />
            </div>
          )}
        </div>
      </div>
    </Bloque>
  );
}

/** Búsquedas de ruta: páginas de sector o dirección + sectores elegidos en el buscador. */
export function sectoresConsultados(r: Resumen) {
  const m = new Map<string, number>();
  for (const o of r.transporte.porOrigen) m.set(o.k, (m.get(o.k) ?? 0) + o.n);
  for (const o of r.transporte.opciones) {
    if (o.k.startsWith("sector:")) m.set(o.k.slice(7), (m.get(o.k.slice(7)) ?? 0) + o.n);
    if (o.k === "direccion") m.set("direccion", (m.get("direccion") ?? 0) + o.n);
  }
  return [...m.entries()].map(([k, n]) => ({ k, label: NOMBRE_SECTOR[k] ?? k, n })).sort((a, b) => b.n - a.n);
}
export const opcionesTransporte = (r: Resumen) => r.transporte.opciones.filter((o) => !o.k.startsWith("sector:") && o.k !== "direccion")
  .map((o) => ({ k: o.k, label: OPCION_LABEL[o.k] ?? o.k, n: o.n }));

export function Transporte({ r }: { r: Resumen }) {
  const sectores = sectoresConsultados(r);
  const consultas = sectores.reduce((s, x) => s + x.n, 0);
  const opciones = opcionesTransporte(r);
  return (
    <Bloque titulo="Orientación y transporte" nota="No se guardan ni se muestran direcciones particulares: sólo el sector o que se buscó una dirección.">
      <div className="mb-6"><Cifra valor={String(consultas)} label="consultas sobre cómo llegar al hospital" /></div>
      <div className="grid gap-8 lg:grid-cols-2">
        <div><h3 className="mb-3 font-bold">Sectores de origen más consultados</h3><BarrasH total={consultas} items={sectores.slice(0, 6).map((x) => ({ label: x.label, n: x.n }))} /></div>
        <div><h3 className="mb-3 font-bold">Opciones de orientación más usadas</h3><BarrasH total={opciones.reduce((s, o) => s + o.n, 0)} items={opciones.map((o) => ({ label: o.label, n: o.n }))} /></div>
      </div>
    </Bloque>
  );
}

/** Apartado complementario, cerrado por defecto. */
export function Desplegable({ titulo, children }: { titulo: string; children: React.ReactNode }) {
  return (
    <details className="group rounded-2xl border border-line bg-white">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-lg font-bold">
        {titulo}<span aria-hidden className="text-2xl text-azul transition-transform group-open:rotate-45">+</span>
      </summary>
      <div className="border-t border-line p-5">{children}</div>
    </details>
  );
}

export function TablaEspecialidad({ r }: { r: Resumen }) {
  if (r.especialidades.length === 0) return <p className="text-ink-soft">Sin citas transcurridas en este período.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm">
        <thead><tr className="border-b border-line text-left text-ink-soft">
          <th className="py-2 pr-3">Especialidad</th><th className="py-2 pr-3 text-right">Citas</th><th className="py-2 pr-3 text-right">Asistió</th>
          <th className="py-2 pr-3 text-right">Avisó</th><th className="py-2 pr-3 text-right">No asistió</th><th className="py-2 pr-3 text-right">Sin respuesta</th><th className="py-2">Motivo principal</th>
        </tr></thead>
        <tbody>
          {r.especialidades.map((e) => (
            <tr key={e.nombre} className="border-b border-line last:border-0">
              <td className="py-2 pr-3 font-bold">{e.nombre}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{e.citas}</td><td className="py-2 pr-3 text-right tabular-nums">{e.asistio}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{e.aviso}</td><td className="py-2 pr-3 text-right tabular-nums">{e.no_asistio}</td>
              <td className="py-2 pr-3 text-right tabular-nums">{e.sin_respuesta}</td><td className="py-2 text-ink-soft">{e.motivoPrincipal ?? "Información insuficiente"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="mt-2 text-sm text-ink-soft">Los nombres se unifican (mayúsculas, tildes y espacios). «Sin respuesta» no significa que la persona asistió.</p>
    </div>
  );
}

export function Comentarios({ recs }: { recs: RecCrudo[] }) {
  const lista = recs.filter((x) => x.motivo_comentario && esMotivo(x.motivo)).sort((a, b) => b.cita_en.localeCompare(a.cita_en)).slice(0, 10)
    .map((x) => ({ motivo: MOTIVOS[x.motivo as Motivo], texto: limpiarComentario(x.motivo_comentario!), cuando: x.no_asistira_en ? "avisó antes" : "no asistió" }));
  if (lista.length === 0) return <p className="text-ink-soft">Sin comentarios en este período.</p>;
  return (
    <>
      <ul className="space-y-3">
        {lista.map((c, i) => <li key={i} className="border-l-4 border-sol pl-3"><p>“{c.texto}”</p><p className="text-sm text-ink-soft">{c.motivo}; {c.cuando}</p></li>)}
      </ul>
      <p className="mt-3 text-sm text-ink-soft">Se ocultan teléfonos, correos y RUT, y no se muestra quién escribió. Los comentarios no se incluyen en el Excel.</p>
    </>
  );
}
