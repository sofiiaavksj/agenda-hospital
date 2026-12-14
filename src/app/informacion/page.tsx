import Link from "next/link";
import { Shell } from "@/components/Shell";
import { Aviso72, GuiaTelefonos } from "@/components/Telefonos";
import { HOSPITAL } from "@/data/transporte";
import { sitio } from "@/config/sitio";
import { obtenerContactos } from "@/lib/contactos";

export const metadata = { title: "Teléfonos y ayuda" };
export const dynamic = "force-dynamic";

/** Dudas frecuentes que no se resuelven con un teléfono. */
const PREGUNTAS = [
  {
    p: "¿Desactivar los recordatorios cancela mi hora?",
    r: "No. Desactivar los recordatorios sólo detiene nuestros avisos. Su hora sigue reservada en el hospital hasta que usted llame para cancelarla.",
  },
  {
    p: "Avisé en esta página que no podré ir. ¿Ya está cancelada?",
    r: "No. Ese aviso nos ayuda a conocer las causas de inasistencia, pero no cancela la hora. Para liberarla, llame al hospital.",
  },
  {
    p: "¿Qué llevo el día de mi hora?",
    r: "Su cédula de identidad y lo que le hayan pedido: resultados de exámenes, orden médica o sus medicamentos. Al crear su recordatorio puede anotar qué llevar y se lo recordamos.",
  },
];

export default async function Page() {
  const { lista } = await obtenerContactos();
  return (
    <Shell back={{ href: "/", label: "Inicio" }}>
      <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">Teléfonos y ayuda</h1>
      <p className="mt-2 text-lg text-ink-soft">
        Para cancelar, cambiar o consultar por su hora, llame al {sitio.hospital}. Toque un número para llamar.
      </p>

      <Aviso72 className="mt-5" />

      <GuiaTelefonos contactos={lista} />

      <section className="mt-10">
        <h2 className="mb-3 text-xl font-bold">Dudas frecuentes</h2>
        <div className="grid gap-3">
          {PREGUNTAS.map((x) => (
            <details key={x.p} className="group rounded-2xl border-2 border-line bg-white open:border-azul">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-5 py-4 text-lg font-bold">
                {x.p}
                <span aria-hidden className="text-2xl text-azul transition-transform group-open:rotate-45">+</span>
              </summary>
              <p className="border-t border-line px-5 py-4">{x.r}</p>
            </details>
          ))}
        </div>
      </section>

      <section className="mt-10 rounded-2xl bg-azul-dark p-5 text-white">
        <h2 className="text-xl font-bold">Dirección del hospital</h2>
        <p className="mt-1 text-white/85">{HOSPITAL.direccion}.</p>
        <Link href="/como-llegar" className="mt-4 inline-flex min-h-[3rem] items-center rounded-xl bg-sol px-5 py-3 font-bold text-ink hover:bg-white">Cómo llegar al hospital</Link>
      </section>
    </Shell>
  );
}
