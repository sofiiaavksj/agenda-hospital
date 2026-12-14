"use client";
import { useActionState, useEffect, useRef, useState, startTransition } from "react";
import { crearRecordatorio, type Estado } from "./actions";
import type { Prellenado } from "@/lib/prellenado";
import { LLEVAR_OPCIONES } from "@/lib/llevar";
import { registrar } from "@/lib/registro";

interface Props {
  hoy: string;
  especialidades: string[];
  rangos: { value: string; label: string }[];
  avisos: { value: string; label: string }[];
  /** Datos que llegan en el link del SMS del hospital. */
  inicial: Prellenado;
  /** Dirección sugerida (por ejemplo, desde la guía de un sector). */
  direccionInicial?: string;
  fuente: "web" | "sms";
  /** Medios de aviso activos (los demás no se muestran). */
  canales: string[];
}

const CANALES = [
  { value: "whatsapp", label: "WhatsApp", ayuda: "Celular", placeholder: "9 1234 5678" },
  { value: "sms", label: "Mensaje de texto", ayuda: "Celular", placeholder: "9 1234 5678" },
  { value: "email", label: "Correo", ayuda: "Correo electrónico", placeholder: "nombre@correo.cl" },
];

/** Título numerado de cada sección del formulario (es una secuencia de pasos). */
function Paso({ n, titulo, opcional, children }: { n: number; titulo: string; opcional?: boolean; children?: React.ReactNode }) {
  return (
    <legend className="mb-4 flex w-full items-center gap-3">
      <span aria-hidden className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-azul-dark text-lg font-bold text-sol">{n}</span>
      <span className="text-2xl font-bold leading-tight">
        <span className="sr-only">Paso {n}: </span>{titulo}{opcional && <span className="text-lg font-normal text-ink-soft"> (opcional)</span>}{children}
      </span>
    </legend>
  );
}
const seccion = "rounded-2xl border border-line bg-white p-4 sm:p-6";

const tile = "flex cursor-pointer items-center gap-3 rounded-xl border-2 border-line bg-white px-4 py-3 has-[:checked]:border-azul has-[:checked]:bg-azul-soft";

export function Formulario({ hoy, especialidades, rangos, avisos, inicial, direccionInicial, fuente, canales }: Props) {
  const [estado, accion, pendiente] = useActionState<Estado, FormData>(crearRecordatorio, {});
  const opciones = CANALES.filter((x) => canales.includes(x.value));
  const [canal, setCanal] = useState(opciones[0]?.value ?? "email");
  const alerta = useRef<HTMLParagraphElement>(null);
  // En el celular el error queda arriba: se lleva la vista hasta él.
  useEffect(() => {
    if (estado.error) { alerta.current?.scrollIntoView({ behavior: "smooth", block: "center" }); alerta.current?.focus(); }
  }, [estado]);
  const c = CANALES.find((x) => x.value === canal)!;
  // Cuenta (sin datos personales) que la persona empezó a completar el formulario.
  const iniciado = useRef(false);
  const alIniciar = () => { if (!iniciado.current) { iniciado.current = true; registrar({ tipo: "formulario_inicio" }); } };
  const err = (campo: string) => estado.campo === campo;

  return (
    <form
      className="space-y-6"
      noValidate
      onFocusCapture={alIniciar}
      // Se envía con onSubmit (no con action) para que, si hay un error, el formulario conserve lo escrito.
      onSubmit={(e) => {
        e.preventDefault();
        const datos = new FormData(e.currentTarget);
        startTransition(() => accion(datos));
      }}
    >
      {estado.error && <p ref={alerta} tabIndex={-1} role="alert" className="rounded-lg border border-risk-alto/30 bg-red-50 px-4 py-3 font-bold text-risk-alto">{estado.error}</p>}
      <input type="text" name="sitio_web" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" />
      <input type="hidden" name="fuente" value={fuente} />

      <fieldset className={seccion}>
        <Paso n={1} titulo="Datos de su hora médica" />
        <div className="grid gap-4 sm:grid-cols-2">
          <label className="block"><span className="label">Fecha</span>
            <input type="date" name="fecha" required min={hoy} defaultValue={inicial.fecha} className={`field ${err("fecha") ? "border-risk-alto" : ""}`} /></label>
          <label className="block"><span className="label">Hora</span>
            <input type="time" name="hora" required step={60} defaultValue={inicial.hora} className={`field ${err("fecha") ? "border-risk-alto" : ""}`} /></label>
          <label className="block sm:col-span-2"><span className="label">Especialidad o examen <span className="font-normal text-ink-soft">(opcional)</span></span>
            <select name="especialidad" defaultValue={inicial.especialidad ?? ""} className="field">
              <option value="">Prefiero no indicarlo</option>
              {/* Si el hospital envía una especialidad que no está en la lista, se agrega. */}
              {inicial.especialidad && !especialidades.includes(inicial.especialidad) && (
                <option value={inicial.especialidad}>{inicial.especialidad}</option>
              )}
              {especialidades.map((e) => <option key={e} value={e}>{e}</option>)}
            </select></label>
          <label className="block sm:col-span-2"><span className="label">Lugar dentro del hospital <span className="font-normal text-ink-soft">(opcional)</span></span>
            <input name="lugar" maxLength={120} defaultValue={inicial.lugar} placeholder="Ej.: Policlínico, 2° piso, box 4" className="field" /></label>
        </div>
      </fieldset>

      <fieldset className={seccion}>
        <Paso n={2} titulo="Cómo y cuándo le avisamos" />
        {opciones.length > 1 ? (
          <div className="grid gap-3 sm:grid-cols-3">
            {opciones.map((x) => (
              <label key={x.value} className={tile}>
                <input type="radio" name="canal" value={x.value} checked={canal === x.value} onChange={() => setCanal(x.value)} className="h-5 w-5 accent-azul" />
                <span className="font-bold">{x.label}</span>
              </label>
            ))}
          </div>
        ) : (
          <input type="hidden" name="canal" value={canal} />
        )}
        <label className="mt-4 block"><span className="label">{c.ayuda}</span>
          <input name="contacto" required inputMode={canal === "email" ? "email" : "tel"} autoComplete={canal === "email" ? "email" : "tel"}
            placeholder={c.placeholder} className={`field text-xl ${err("contacto") ? "border-risk-alto" : ""}`} /></label>
        {canal !== "email" && <p className="mt-2 text-base text-ink-soft">Si su número no es chileno, escríbalo con el código de su país, por ejemplo +58 o +51.</p>}
        <label className="mt-4 block"><span className="label">Nombre <span className="font-normal text-ink-soft">(opcional, para saludarle)</span></span>
          <input name="nombre" maxLength={80} autoComplete="given-name" defaultValue={inicial.nombre} className="field" /></label>
        <p className="mb-3 mt-6 font-bold">¿Cuándo quiere los avisos?</p>
        <div className="grid gap-3">
          {avisos.map((a) => (
            <label key={a.value} className={tile}>
              <input type="checkbox" name="avisos" value={a.value} defaultChecked={a.value !== "dos_dias"} className="h-5 w-5 accent-azul" />
              {a.label}
            </label>
          ))}
        </div>
        <p className="mb-3 mt-6 font-bold">¿En qué horario prefiere recibirlos?</p>
        <div className="grid gap-3">
          {rangos.map((r, i) => (
            <label key={r.value} className={tile}>
              <input type="radio" name="rango" value={r.value} defaultChecked={i === 1} className="h-5 w-5 accent-azul" />
              {r.label}
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className={seccion}>
        <Paso n={3} titulo="Qué llevar: documentos e indicaciones" opcional />
        <p className="mb-3 text-ink-soft">Se lo recordamos en cada aviso. La cédula de identidad se la recordamos siempre.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          {LLEVAR_OPCIONES.map((o) => (
            <label key={o} className={tile}>
              <input type="checkbox" name="llevar" value={o} className="h-5 w-5 shrink-0 accent-azul" />
              {o}
            </label>
          ))}
        </div>
        <label className="mt-3 block"><span className="label">Otra cosa</span>
          <input name="llevar_otro" maxLength={120} defaultValue={inicial.llevar} placeholder="Ej.: ir en ayunas, ir acompañado" className="field" /></label>
      </fieldset>

      <fieldset className={seccion}>
        <Paso n={4} titulo="Desde dónde viaja, para orientarle" opcional />
        <p className="mb-3 text-ink-soft">Escriba su dirección y el aviso incluirá la ruta hasta el hospital.</p>
        <label className="block"><span className="sr-only">Dirección</span>
          <input name="direccion" maxLength={150} autoComplete="street-address" defaultValue={direccionInicial}
            placeholder="Ej.: Los Pescadores 1234, Coquimbo" className="field" /></label>
      </fieldset>

      <label className={`flex items-start gap-3 rounded-xl border-2 bg-white p-4 ${err("consentimiento") ? "border-risk-alto" : "border-line"}`}>
        <input type="checkbox" name="consentimiento" className="mt-1 h-5 w-5 shrink-0 accent-azul" />
        <span>Autorizo que me envíen estos avisos. Mis datos se usan sólo para esto y se borran 30 días después de la cita.</span>
      </label>

      <button type="submit" disabled={pendiente} aria-busy={pendiente} className="btn-primary w-full py-4 text-xl">
        {pendiente ? "Registrando…" : "Activar mi recordatorio"}
      </button>
    </form>
  );
}
