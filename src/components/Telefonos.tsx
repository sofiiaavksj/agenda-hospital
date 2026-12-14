"use client";
import { useState } from "react";
import { CATEGORIAS, NECESIDADES, enlaceLlamar, formatoTelefono, type Contacto, type Necesidad } from "@/data/contactos";
import { registrar } from "@/lib/registro";

/** Aviso de las 72 horas: se muestra arriba de los teléfonos y en la página de la cita. */
export function Aviso72({ className = "" }: { className?: string }) {
  return (
    <div role="note" className={`rounded-2xl border-2 border-sol bg-sol-soft p-4 sm:p-5 ${className}`}>
      <p className="text-lg font-bold">Si no podrá asistir, avise al hospital con al menos 72 horas (3 días) de anticipación.</p>
      <p className="mt-1">Así otro paciente puede usar esa hora. Si faltan menos de 3 días, llame igual: le dirán qué hacer.</p>
    </div>
  );
}

const ESTILO: Record<Contacto["categoria"], { borde: string; icono: string; numero: string }> = {
  administrativo: { borde: "border-azul bg-white", icono: "bg-azul text-white", numero: "text-azul" },
  orientacion: { borde: "border-line bg-white", icono: "bg-azul-soft text-azul-dark", numero: "text-azul-dark" },
  emergencia: { borde: "border-[#C4321F]/50 bg-white", icono: "bg-[#C4321F] text-white", numero: "text-[#A52818]" },
};

/** Tarjeta de un servicio con uno o dos números. Cada número es un botón para llamar. */
export function TarjetaTelefono({ c, necesidad, compacto = false }: { c: Contacto; necesidad?: Necesidad; compacto?: boolean }) {
  const e = ESTILO[c.categoria];
  const numeros = [c.numero, c.numero2].filter((n): n is string => !!n);
  return (
    <li className={`rounded-2xl border-2 p-4 ${e.borde}`}>
      <div className="flex items-start gap-3">
        <IconoTelefono className={`h-11 w-11 ${e.icono}`} />
        <div className="min-w-0 flex-1">
          <p className="font-bold leading-snug">{c.servicio}</p>
          {!compacto && c.descripcion && <p className="mt-0.5 text-base text-ink-soft">{c.descripcion}</p>}
          {c.horario && <p className="mt-0.5 text-base text-ink-soft">Horario: {c.horario}.</p>}
        </div>
      </div>
      <div className={`mt-3 grid gap-2 ${numeros.length > 1 ? "sm:grid-cols-2" : ""}`}>
        {numeros.map((n) => (
          <a key={n} href={enlaceLlamar(n)}
            onClick={() => registrar({ tipo: "contacto", servicio: c.servicio, numero: n, necesidad })}
            className="flex min-h-[3.25rem] items-center justify-between gap-3 rounded-xl border-2 border-line bg-white px-4 py-2 hover:border-azul hover:bg-azul-soft">
            <span className={`text-2xl font-bold tracking-tight ${e.numero}`}>{formatoTelefono(n)}</span>
            <span className="rounded-full bg-azul px-3 py-1 text-base font-bold text-white">Llamar</span>
          </a>
        ))}
      </div>
    </li>
  );
}

/** Lista simple (por ejemplo, en la página de la cita). */
export function BotonesLlamar({ contactos, necesidad, compacto = false }: { contactos: Contacto[]; necesidad?: Necesidad; compacto?: boolean }) {
  return <ul className="grid gap-3">{contactos.map((c) => <TarjetaTelefono key={c.id} c={c} necesidad={necesidad} compacto={compacto} />)}</ul>;
}

/**
 * Página de teléfonos: la persona puede elegir qué necesita (cancelar, cambiar
 * o consultar) para ver primero los números que corresponden. Elegir es
 * opcional: todos los teléfonos están siempre visibles y se puede llamar sin responder nada.
 */
export function GuiaTelefonos({ contactos }: { contactos: Contacto[] }) {
  const [necesidad, setNecesidad] = useState<Necesidad | null>(null);
  const admin = contactos.filter((c) => c.categoria === "administrativo");
  const otros = contactos.filter((c) => c.categoria !== "administrativo");
  const sugeridos = necesidad ? admin.filter((c) => c.necesidades.includes(necesidad)) : [];
  const resto = necesidad ? admin.filter((c) => !c.necesidades.includes(necesidad)) : admin;

  return (
    <>
      <section className="mt-6" aria-labelledby="t-necesidad">
        <h2 id="t-necesidad" className="mb-3 text-xl font-bold">¿Qué necesita hacer?</h2>
        <div className="grid gap-2 sm:grid-cols-3" role="group">
          {(Object.keys(NECESIDADES) as Necesidad[]).map((n) => (
            <button key={n} type="button" aria-pressed={necesidad === n} onClick={() => setNecesidad(necesidad === n ? null : n)}
              className={`min-h-[3.5rem] rounded-xl border-2 px-4 py-3 text-lg font-bold ${necesidad === n ? "border-azul bg-azul text-white" : "border-azul bg-white text-azul-dark hover:bg-azul-soft"}`}>
              {NECESIDADES[n].titulo}
            </button>
          ))}
        </div>
        {necesidad && (
          <div className="mt-4" aria-live="polite">
            <p className="mb-3 rounded-xl bg-azul-soft px-4 py-3">{NECESIDADES[necesidad].ayuda}</p>
            <ul className="grid gap-3">{sugeridos.map((c) => <TarjetaTelefono key={c.id} c={c} necesidad={necesidad} />)}</ul>
            {necesidad !== "consultar" && (
              <p className="mt-3 text-base text-ink-soft">¿No sabe si su hora es nueva o de control? Es nueva si es la primera vez que lo atienden en esa especialidad; si ya fue antes y le dieron otra hora para seguir, es de control.</p>
            )}
          </div>
        )}
      </section>

      {resto.length > 0 && (
        <section className="mt-8" aria-labelledby="t-hospital">
          <h2 id="t-hospital" className="mb-3 text-xl font-bold">{necesidad ? "Otros teléfonos del hospital" : CATEGORIAS.administrativo}</h2>
          <ul className="grid gap-3">{resto.map((c) => <TarjetaTelefono key={c.id} c={c} necesidad={necesidad ?? undefined} />)}</ul>
        </section>
      )}

      {otros.length > 0 && (
        <section className="mt-8 rounded-2xl bg-mist p-4 ring-1 ring-line sm:p-5" aria-labelledby="t-otros">
          <h2 id="t-otros" className="text-xl font-bold">Orientación de salud y emergencias</h2>
          <p className="mb-3 mt-1 text-base text-ink-soft">No son teléfonos del hospital: no sirven para cancelar ni cambiar horas.</p>
          <ul className="grid gap-3">{otros.map((c) => <TarjetaTelefono key={c.id} c={c} />)}</ul>
        </section>
      )}
    </>
  );
}

export function IconoTelefono({ className = "h-12 w-12 bg-azul text-white" }: { className?: string }) {
  return (
    <span aria-hidden className={`inline-flex shrink-0 items-center justify-center rounded-xl ${className}`}>
      <svg viewBox="0 0 24 24" className="h-6 w-6" fill="currentColor">
        <path d="M6.6 10.8a15.1 15.1 0 0 0 6.6 6.6l2.2-2.2a1 1 0 0 1 1-.25 11.4 11.4 0 0 0 3.6.57 1 1 0 0 1 1 1V20a1 1 0 0 1-1 1A17 17 0 0 1 3 4a1 1 0 0 1 1-1h3.5a1 1 0 0 1 1 1c0 1.25.2 2.45.57 3.57a1 1 0 0 1-.25 1z" />
      </svg>
    </span>
  );
}
