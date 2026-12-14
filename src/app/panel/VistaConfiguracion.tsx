import { db } from "@/lib/supabase";
import { obtenerContactos } from "@/lib/contactos";
import { traerHistorial } from "@/lib/consolidacion";
import { canalesActivos } from "@/lib/canales";
import { formatDateTime } from "@/lib/time";
import { CATEGORIAS, NECESIDADES, formatoTelefono, type Contacto, type Necesidad } from "@/data/contactos";
import { BarrasH } from "@/components/panel/Graficos";
import { Advertencia, Tarjeta, fmtFecha } from "./comun";
import { guardarContacto, cambiarActivo } from "./acciones";
import type { Resumen } from "@/lib/estadisticas";

const ESTADO: Record<string, { label: string; ayuda: string }> = {
  enviado: { label: "Enviado", ayuda: "Entregado al servicio de correo o de mensajería: envío real." },
  simulado: { label: "Simulado", ayuda: "Generado en modo de prueba: no se envió a nadie." },
  fallido: { label: "Falló", ayuda: "El servicio de envío lo rechazó; vea el detalle del error abajo." },
  omitido: { label: "Omitido", ayuda: "No se envió porque ya no correspondía: recordatorios desactivados, aviso de no asistencia o cita ya pasada." },
  pendiente: { label: "Pendiente", ayuda: "Programado para enviarse más adelante." },
};
const TIPO: Record<string, string> = { confirmacion: "Confirmación", cuatro_dias: "Aviso 4 días antes", dos_dias: "Aviso 2 días antes", un_dia: "Aviso 1 día antes", mismo_dia: "Aviso del mismo día", post_cita: "Encuesta «¿Pudo asistir?»" };
const CANAL: Record<string, string> = { whatsapp: "WhatsApp", sms: "SMS", email: "Correo" };
const RANGO: Record<string, string> = { manana: "Mañana (9:00 a 12:00)", tarde: "Tarde (15:00 a 18:00)", noche: "Noche (19:00 a 21:00)" };

function FormContacto({ c }: { c?: Contacto }) {
  const campo = "field text-base";
  return (
    <form action={guardarContacto} className="grid gap-3 sm:grid-cols-2">
      {c && <input type="hidden" name="id" value={c.id} />}
      <label className="sm:col-span-2"><span className="label text-sm">Servicio</span><input name="servicio" required maxLength={80} defaultValue={c?.servicio} className={campo} /></label>
      <label><span className="label text-sm">Teléfono</span><input name="numero" required inputMode="tel" defaultValue={c?.numero} placeholder="512336855" className={campo} /></label>
      <label><span className="label text-sm">Segundo teléfono (opcional)</span><input name="numero2" inputMode="tel" defaultValue={c?.numero2 ?? ""} className={campo} /></label>
      <label className="sm:col-span-2"><span className="label text-sm">Horario de atención (opcional)</span><input name="horario" maxLength={140} defaultValue={c?.horario ?? ""} placeholder="Lunes a viernes, 08:00 a 16:00" className={campo} /></label>
      <label className="sm:col-span-2"><span className="label text-sm">Para qué sirve (opcional)</span><input name="descripcion" maxLength={220} defaultValue={c?.descripcion ?? ""} className={campo} /></label>
      <label><span className="label text-sm">Tipo</span>
        <select name="categoria" defaultValue={c?.categoria ?? "administrativo"} className={campo}>
          {Object.entries(CATEGORIAS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select></label>
      <label><span className="label text-sm">Orden en la página</span><input name="orden" type="number" min={0} max={999} defaultValue={c?.orden ?? 10} className={campo} /></label>
      <fieldset className="sm:col-span-2">
        <legend className="label text-sm">Se sugiere para</legend>
        <div className="flex flex-wrap gap-3">
          {(Object.keys(NECESIDADES) as Necesidad[]).map((n) => (
            <label key={n} className="flex items-center gap-2 text-base"><input type="checkbox" name="necesidades" value={n} defaultChecked={c?.necesidades.includes(n)} className="h-5 w-5 accent-azul" />{NECESIDADES[n].titulo}</label>
          ))}
        </div>
      </fieldset>
      <label className="flex items-center gap-2 text-base sm:col-span-2"><input type="checkbox" name="activo" defaultChecked={c ? c.activo : true} className="h-5 w-5 accent-azul" />Visible para los pacientes</label>
      <div className="sm:col-span-2"><button className="btn-primary">{c ? "Guardar cambios" : "Agregar teléfono"}</button></div>
    </form>
  );
}

export async function VistaConfiguracion({ r, ok, error }: { r: Resumen; ok?: string; error?: string }) {
  const { lista, desdeBase } = await obtenerContactos({ incluirInactivos: true });
  const sb = db();
  const [{ data: ultimos }, historial] = await Promise.all([
    sb.from("mensajes").select("tipo, estado, error, enviado_en, recordatorio:recordatorios(canal)").neq("estado", "pendiente").order("enviado_en", { ascending: false }).limit(15),
    traerHistorial(sb, "2100-01-01", "2100-01-01"),
  ]);
  const totalMsgs = r.mensajes.reduce((s, m) => s + m.n, 0);
  const porEstado = new Map<string, number>();
  for (const m of r.mensajes) { const e = m.k.split("|")[1]; porEstado.set(e, (porEstado.get(e) ?? 0) + m.n); }
  const correoReal = !!(process.env.SMTP_USER && process.env.SMTP_PASS) || !!process.env.RESEND_API_KEY;

  return (
    <div className="space-y-8">
      {(ok || error) && <p role={error ? "alert" : "status"} className={`rounded-xl px-4 py-3 font-bold ${error ? "bg-red-50 text-risk-alto" : "bg-emerald-50 text-risk-bajo"}`}>{error ?? ok}</p>}

      <section id="telefonos" className="scroll-mt-4 space-y-4">
        <div>
          <h2 className="text-2xl font-bold">Teléfonos que ve el paciente</h2>
          <p className="text-ink-soft">Los cambios se publican de inmediato en «Teléfonos y ayuda» y en la página de cada cita. Para quitar un teléfono, desactívelo.</p>
        </div>
        {!desdeBase && <Advertencia>Para editar los teléfonos desde aquí falta ejecutar la migración de diciembre en Supabase. Mientras tanto, la página muestra la lista incluida en el código (abajo, sólo lectura).</Advertencia>}
        <ul className="grid gap-3">
          {lista.map((c) => (
            <li key={c.id} className={`rounded-2xl border bg-white ${c.activo ? "border-line" : "border-dashed border-line opacity-70"}`}>
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-bold">{c.orden}. {c.servicio} {!c.activo && <span className="ml-2 rounded-full bg-zinc-200 px-2 py-0.5 text-xs">Desactivado</span>}</p>
                  <p className="text-sm text-ink-soft">{[c.numero, c.numero2].filter(Boolean).map((n) => formatoTelefono(n!)).join(" y ")}{c.horario ? `; ${c.horario}` : ""}; {CATEGORIAS[c.categoria]}</p>
                </div>
                {desdeBase && (
                  <form action={cambiarActivo}>
                    <input type="hidden" name="id" value={c.id} /><input type="hidden" name="activo" value={c.activo ? "0" : "1"} />
                    <button className="btn-secondary btn-sm">{c.activo ? "Desactivar" : "Activar"}</button>
                  </form>
                )}
              </div>
              {desdeBase && (
                <details className="border-t border-line">
                  <summary className="cursor-pointer list-none px-4 py-2.5 text-sm font-bold text-azul">Editar</summary>
                  <div className="border-t border-line p-4"><FormContacto c={c} /></div>
                </details>
              )}
            </li>
          ))}
        </ul>
        {desdeBase && (
          <details className="rounded-2xl border-2 border-azul bg-white">
            <summary className="cursor-pointer list-none px-4 py-3 font-bold text-azul">+ Agregar un teléfono</summary>
            <div className="border-t border-line p-4"><FormContacto /></div>
          </details>
        )}
      </section>

      <section className="space-y-4">
        <div>
          <h2 className="text-2xl font-bold">Funcionamiento de la plataforma</h2>
          <p className="text-ink-soft">Últimos 30 días. Información técnica para supervisar los avisos y el historial.</p>
        </div>
        <p className="rounded-xl bg-white p-4 text-sm ring-1 ring-line">
          Modo de envío actual: <strong>{correoReal ? "real" : "simulado (prueba)"}</strong>. Medios ofrecidos a los pacientes: {canalesActivos().map((c) => CANAL[c]).join(", ")}.
          {" "}WhatsApp y SMS se activan sólo con la versión avanzada (servicio pagado).
        </p>
        <div className="grid gap-6 lg:grid-cols-3">
          <Tarjeta titulo="Avisos por estado" nota={`${totalMsgs} avisos programados o enviados.`}>
            <BarrasH total={totalMsgs} items={["enviado", "simulado", "fallido", "omitido", "pendiente"].map((e) => ({ label: ESTADO[e].label, n: porEstado.get(e) ?? 0, detalle: ESTADO[e].ayuda }))} />
          </Tarjeta>
          <Tarjeta titulo="Horario preferido para recibir avisos">
            <BarrasH total={r.activaciones} items={r.rango.map((x) => ({ label: RANGO[x.k] ?? x.k, n: x.n }))} />
          </Tarjeta>
          <Tarjeta titulo="Medio de envío elegido">
            <BarrasH total={r.activaciones} items={r.medio.map((x) => ({ label: CANAL[x.k] ?? x.k, n: x.n }))} />
            <p className="mt-3 text-sm text-ink-soft">Con «qué llevar» indicado: {r.conLlevar}. Recordatorios desactivados por los pacientes: {r.desactivados}.</p>
          </Tarjeta>
        </div>
        <Tarjeta titulo="Avisos por tipo y estado">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[520px] text-sm">
              <thead><tr className="border-b border-line text-left text-ink-soft"><th className="py-2 pr-3">Tipo</th>{["enviado", "simulado", "fallido", "omitido", "pendiente"].map((e) => <th key={e} className="py-2 pr-3 text-right">{ESTADO[e].label}</th>)}</tr></thead>
              <tbody>
                {Object.keys(TIPO).map((t) => (
                  <tr key={t} className="border-b border-line last:border-0">
                    <td className="py-2 pr-3 font-bold">{TIPO[t]}</td>
                    {["enviado", "simulado", "fallido", "omitido", "pendiente"].map((e) => <td key={e} className="py-2 pr-3 text-right tabular-nums">{r.mensajes.find((m) => m.k === `${t}|${e}`)?.n ?? 0}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Tarjeta>
        <Tarjeta titulo="Últimos avisos procesados" nota="Sin destinatarios ni contenido, para no exponer datos personales.">
          <ul className="divide-y divide-line text-sm">
            {(ultimos ?? []).map((m: any, i: number) => (
              <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                <span>{TIPO[m.tipo] ?? m.tipo} por {CANAL[m.recordatorio?.canal] ?? "—"}</span>
                <span className="text-ink-soft">{m.enviado_en ? formatDateTime(m.enviado_en) : ""}: <strong className="text-ink">{ESTADO[m.estado]?.label ?? m.estado}</strong>{m.error ? ` (${String(m.error).slice(0, 80)})` : ""}</span>
              </li>
            ))}
            {(ultimos ?? []).length === 0 && <li className="py-2 text-ink-soft">Sin avisos procesados.</li>}
          </ul>
        </Tarjeta>
        <Tarjeta titulo="Historial estadístico (consolidación automática)"
          nota="Cada hora, la tarea programada guarda los conteos de los últimos 29 días, verifica lo guardado y sólo entonces borra los datos personales con más de 30 días.">
          {!historial.disponible ? <Advertencia>El historial aún no está activo: falta ejecutar la migración de diciembre.</Advertencia> : (
            <>
              <p className="text-sm">Historial completo desde: <strong>{historial.cobertura ? fmtFecha(historial.cobertura) : "aún sin días consolidados"}</strong>.
                {" "}Conservación: {process.env.HISTORIAL_MESES ? `${process.env.HISTORIAL_MESES} meses (HISTORIAL_MESES)` : "sin límite definido (el hospital puede fijarlo con HISTORIAL_MESES)"}.</p>
              <ul className="mt-3 divide-y divide-line text-sm">
                {historial.ultimas.map((u: any, i: number) => (
                  <li key={i} className="flex flex-wrap justify-between gap-2 py-2">
                    <span>{formatDateTime(u.ejecutado_en)}: <strong className={u.ok ? "text-risk-bajo" : "text-risk-alto"}>{u.ok ? "correcta" : "con error"}</strong></span>
                    <span className="text-ink-soft">{u.detalle}{u.borrados ? `; ${u.borrados} registros personales borrados` : ""}</span>
                  </li>
                ))}
                {historial.ultimas.length === 0 && <li className="py-2 text-ink-soft">Todavía no se ejecuta la consolidación.</li>}
              </ul>
            </>
          )}
        </Tarjeta>
      </section>
    </div>
  );
}
