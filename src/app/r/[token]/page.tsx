import Link from "next/link";
import { notFound } from "next/navigation";
import { Shell, Notice } from "@/components/Shell";
import { SubmitButton } from "@/components/SubmitButton";
import { db } from "@/lib/supabase";
import { leerToken } from "@/lib/token";
import { ocultarContacto, RANGOS, type Rango } from "@/lib/agenda";
import { formatDateLong, formatTime, formatDateTime, relativeDays } from "@/lib/time";
import { origenPorId, HOSPITAL } from "@/data/transporte";
import { sitio } from "@/config/sitio";
import { googleCalendarUrl } from "@/lib/calendario";
import { enlaceTransporte } from "@/lib/despacho";
import { CamposMotivo } from "@/components/Motivos";
import { MOTIVOS, MOTIVOS_ANTES, MOTIVOS_DESPUES, esMotivo } from "@/lib/motivos";
import { anular, noPodreIr, responderAsistencia } from "./actions";
import { BotonesLlamar, Aviso72 } from "@/components/Telefonos";
import { obtenerContactos } from "@/lib/contactos";
import { paraNecesidad } from "@/data/contactos";
import { IrA } from "@/components/IrA";
import { AgregarCalendario } from "@/components/AgregarCalendario";
import { CompartirCita } from "@/components/CompartirCita";
import { appUrl } from "@/config/sitio";
import { IconoBolso } from "@/components/Iconos";
import { listaLlevar, textoLlevar } from "@/lib/llevar";

export const metadata = { title: "Mi recordatorio", referrer: "no-referrer", robots: { index: false } };
export const dynamic = "force-dynamic";

const TIPO: Record<string, string> = {
  confirmacion: "Confirmación de registro", cuatro_dias: "Aviso 4 días antes", dos_dias: "Aviso 2 días antes", un_dia: "Aviso 1 día antes",
  mismo_dia: "Aviso el mismo día", post_cita: "Pregunta: ¿pudo asistir?",
};
const CANAL: Record<string, string> = { whatsapp: "WhatsApp", sms: "mensaje de texto", email: "correo" };

export default async function Page(props: { params: Promise<{ token: string }>; searchParams: Promise<{ nuevo?: string; aviso?: string; ok?: string }> }) {
  const [params, searchParams] = await Promise.all([props.params, props.searchParams]);
  const id = leerToken(params.token);
  if (!id) notFound();
  const sb = db();
  const [{ data: r }, { data: msgs }] = await Promise.all([
    sb.from("recordatorios").select("*").eq("id", id).maybeSingle(),
    sb.from("mensajes").select("tipo, enviar_en, estado").eq("recordatorio_id", id).order("enviar_en"),
  ]);
  if (!r) {
    return <Shell><h1 className="text-2xl font-bold">Este recordatorio ya no existe</h1><p className="mt-2 text-ink-soft">Los datos se borran 30 días después de la cita.</p><Link href="/recordatorio" className="btn-primary mt-6">Crear un recordatorio</Link></Shell>;
  }
  const pasada = new Date(r.cita_en) <= new Date();
  const horasRestantes = (new Date(r.cita_en).getTime() - Date.now()) / 3_600_000;
  const limite72 = new Date(new Date(r.cita_en).getTime() - 72 * 3_600_000);
  const { lista: contactos } = await obtenerContactos();
  const agendamiento = paraNecesidad(contactos, "cancelar");
  const origen = r.origen ? origenPorId(r.origen) : undefined;
  const hidden = <input type="hidden" name="token" value={params.token} />;
  const rutaLlegar = enlaceTransporte("", r);
  const calendarioGoogle = googleCalendarUrl({
    titulo: `Hora médica${r.especialidad ? `: ${r.especialidad}` : ""}`,
    inicio: new Date(r.cita_en),
    lugar: `${sitio.hospital}, ${HOSPITAL.direccion}`,
    detalle: [r.lugar && `Lugar: ${r.lugar}.`, sitio.totem, `No olvide: ${textoLlevar(r.llevar)}.`, "Llegue 20 minutos antes."].filter(Boolean).join("\n"),
  });

  return (
    <Shell>
      {(searchParams.nuevo || searchParams.ok || searchParams.aviso) && (
        <IrA key={`${searchParams.nuevo}${searchParams.ok}${searchParams.aviso}`} id={searchParams.aviso ? "aviso" : "resultado"} arriba={!searchParams.aviso} />
      )}
      <div id="resultado" tabIndex={-1} className="scroll-mt-4 outline-none">
      {searchParams.nuevo && (
          <Notice ok={`Listo. Le enviamos una confirmación por ${CANAL[r.canal]} a ${ocultarContacto(r.contacto)}. Guarde ese mensaje: trae el enlace a esta página.`} />
        )}
        <Notice ok={searchParams.ok} />
      </div>

      <div className="flex overflow-hidden rounded-2xl border border-line bg-white">
        <div className="min-w-0 flex-1 p-5 sm:p-7">
          <p className="text-lg font-bold text-azul">{r.especialidad ?? "Hora médica"}</p>
          <p className="mt-3 text-xl first-letter:uppercase">{formatDateLong(r.cita_en)}</p>
          <p className="text-6xl font-bold leading-none tracking-tight sm:text-7xl">{formatTime(r.cita_en)}</p>
          <p className="mt-4 text-ink-soft">{sitio.hospital}{r.lugar && <><br />{r.lugar}</>}</p>
        </div>
        <div className={`flex w-28 shrink-0 flex-col items-center justify-center gap-1 border-l-2 border-dashed border-line p-3 text-center sm:w-36 ${
          r.anulado_en || r.no_asistira_en ? "bg-zinc-100 text-zinc-600" : "bg-azul-soft text-azul"}`}>
          <span className="text-lg font-bold leading-tight">{r.anulado_en ? "Recordatorios desactivados" : r.no_asistira_en ? "No asistirá" : pasada ? "Cita pasada" : "Avisos activos"}</span>
          {!pasada && <span className="text-base first-letter:uppercase">{relativeDays(r.cita_en)}</span>}
        </div>
      </div>

      {/* Indicación al llegar (tótem) */}
      {!pasada && !r.anulado_en && !r.no_asistira_en && sitio.totem && (
        <section className="mt-6 flex items-start gap-4 rounded-2xl border-2 border-sol bg-sol-soft p-5">
          <span aria-hidden className="mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink text-xl font-bold text-white">i</span>
          <div>
            <h2 className="text-xl font-bold">Al llegar al hospital</h2>
            <p className="mt-1">{sitio.totem}</p>
          </div>
        </section>
      )}

      {/* Qué llevar */}
      {!pasada && !r.anulado_en && !r.no_asistira_en && (
        <section className="mt-6 rounded-2xl border-2 border-azul bg-white p-5">
          <h2 className="flex items-center gap-3 text-xl font-bold">
            <span className="inline-flex h-10 w-10 items-center justify-center rounded-lg bg-azul text-white"><IconoBolso className="h-6 w-6" /></span>
            No olvide llevar
          </h2>
          <ul className="mt-3 space-y-2">
            {listaLlevar(r.llevar).map((x) => (
              <li key={x} className="flex items-start gap-3 text-lg">
                <span aria-hidden className="mt-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded border-2 border-azul text-sm font-bold text-azul">✓</span>
                {x}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Después de la cita */}
      {pasada && !r.no_asistira_en && (
        <section className="mt-8 rounded-2xl border-2 border-azul bg-white p-5">
          {r.asistio === null ? (
            <>
              <h2 className="text-2xl font-bold">¿Pudo asistir a su hora?</h2>
              <form action={responderAsistencia} className="mt-4">{hidden}<input type="hidden" name="asistio" value="1" /><SubmitButton className="btn-primary w-full py-4 text-lg">Sí, asistí</SubmitButton></form>
              <details className="mt-3 rounded-xl border-2 border-line bg-white">
                <summary className="cursor-pointer list-none px-5 py-4 text-center text-lg font-bold">No pude ir</summary>
                <form action={responderAsistencia} className="space-y-4 border-t border-line px-5 py-4">
                  {hidden}<input type="hidden" name="asistio" value="0" />
                  <CamposMotivo opciones={MOTIVOS_DESPUES} pregunta="¿Qué le impidió asistir?" />
                  <SubmitButton className="btn-primary w-full py-3">Enviar respuesta</SubmitButton>
                </form>
              </details>
            </>
          ) : (
            <p className="text-lg font-bold">
              Gracias. Registramos que {r.asistio ? "asistió" : "no pudo asistir"}{!r.asistio && esMotivo(r.motivo) ? ` (${MOTIVOS[r.motivo as keyof typeof MOTIVOS].toLowerCase()})` : ""}.
            </p>
          )}
        </section>
      )}

      {/* "No podré ir": la plataforma no puede liberar la hora; orienta a llamar al hospital. */}
      {(searchParams.aviso || r.no_asistira_en) && !pasada && (
        <section id="aviso" tabIndex={-1} className="mt-8 scroll-mt-4 rounded-2xl border-2 border-sol bg-sol-soft p-5 outline-none">
          <h2 className="text-2xl font-bold">Ahora llame al hospital para cancelar su hora</h2>
          <p className="mt-2">Registramos su aviso y ya no le enviaremos recordatorios, pero <strong>su hora sigue reservada</strong> hasta que llame al hospital. Así otro paciente podrá usarla.</p>
          <p className="mt-2">{horasRestantes >= 72 ? `Hágalo antes del ${formatDateLong(limite72)} a las ${formatTime(limite72)} (72 horas antes de su cita).` : "Faltan menos de 72 horas para su cita: llame igual, le indicarán qué hacer."}</p>
          <div className="mt-4"><BotonesLlamar contactos={agendamiento} necesidad="cancelar" compacto /></div>
        </section>
      )}

      {!pasada && !r.anulado_en && !r.no_asistira_en && (
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <AgregarCalendario google={calendarioGoogle} ics={`/r/${params.token}/calendario`} className="btn-primary py-4" />
          <Link href={rutaLlegar} className="btn-secondary py-4">
            Cómo llegar y a qué hora salir{r.direccion_origen ? ` desde ${r.direccion_origen}` : origen ? ` desde ${origen.nombre}` : ""}
          </Link>
        </div>
      )}

      {!pasada && !r.anulado_en && !r.no_asistira_en && (
        <CompartirCita datos={{
          nombre: r.nombre, citaEn: r.cita_en, especialidad: r.especialidad, lugar: r.lugar, llevar: r.llevar,
          hospital: sitio.hospital, totem: sitio.totem,
          enlaceLlegar: `${appUrl()}/como-llegar?hora=${encodeURIComponent(formatTime(r.cita_en))}`,
        }} />
      )}

      {/* Avisos programados */}
      {!r.anulado_en && (
        <section className="mt-10">
          <h2 className="mb-3 text-xl font-bold">Avisos por {CANAL[r.canal]} a {ocultarContacto(r.contacto)}</h2>
          <ul className="divide-y divide-line rounded-xl border border-line bg-white">
            {(msgs ?? []).map((m: any) => (
              <li key={m.tipo} className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
                <span>{TIPO[m.tipo]}</span>
                <span className="text-base text-ink-soft">
                  {m.estado === "pendiente" ? `Programado: ${formatDateTime(m.enviar_en)}` : m.estado === "omitido" ? "No se enviará" : m.estado === "fallido" ? "No se pudo enviar" : "Enviado"}
                </span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-base text-ink-soft">Horario elegido: {RANGOS[r.rango as Rango].label.toLowerCase()}.</p>
        </section>
      )}

      {!pasada && !r.anulado_en && (
        <section className="mt-10 space-y-3" aria-labelledby="t-no-ire">
          {!r.no_asistira_en && (
            <>
              <h2 id="t-no-ire" className="text-xl font-bold">¿No podrá asistir?</h2>
              <Aviso72 />
              <p className="text-base">{horasRestantes >= 72
                ? <>Para su hora, el plazo es hasta el <strong>{formatDateLong(limite72)} a las {formatTime(limite72)}</strong>.</>
                : <>Faltan menos de 72 horas para su cita. Llame igual al hospital: le indicarán qué hacer.</>}</p>
              <BotonesLlamar contactos={agendamiento} necesidad="cancelar" compacto />
              <details className="rounded-xl border-2 border-line bg-white">
                <summary className="cursor-pointer list-none px-5 py-4 text-center text-lg font-bold">Contarnos por qué no podrá ir</summary>
                <form action={noPodreIr} className="space-y-4 border-t border-line px-5 py-4">
                  {hidden}
                  <p className="text-base text-ink-soft">Esto nos ayuda a mejorar y detiene los recordatorios. <strong>No cancela su hora:</strong> para cancelarla, llame al hospital.</p>
                  <CamposMotivo opciones={MOTIVOS_ANTES} pregunta="¿Por qué no podrá asistir?" />
                  <SubmitButton className="btn-primary w-full py-3">Enviar aviso</SubmitButton>
                </form>
              </details>
            </>
          )}
          <details className="rounded-xl border border-line bg-white">
            <summary className="cursor-pointer list-none px-5 py-4 font-bold">Desactivar los recordatorios</summary>
            <form action={anular} className="border-t border-line px-5 py-4">
              {hidden}
              <p className="mb-3"><strong>Desactivar los recordatorios no cancela su hora médica.</strong> Sólo dejaremos de enviarle mensajes. Para cancelar su hora, llame al hospital.</p>
              <SubmitButton className="btn-danger">Desactivar recordatorios</SubmitButton>
            </form>
          </details>
          <p className="pt-2 text-base text-ink-soft">¿Cambió la fecha de su hora? Desactive estos recordatorios y <Link href="/recordatorio" className="link">cree uno nuevo</Link>. <Link href="/informacion" className="link">Todos los teléfonos del hospital</Link>.</p>
        </section>
      )}
    </Shell>
  );
}
