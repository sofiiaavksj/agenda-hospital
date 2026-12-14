import { MODO_LABEL, type Opcion, PARADEROS, HOSPITAL, mapsUrl, uberUrl } from "@/data/transporte";
import { EnlaceApp } from "./EnlaceApp";

/** Letrero de línea, como el que llevan las micros en el parabrisas. */
export function Linea({ texto }: { texto: string }) {
  const [num, ...resto] = texto.split(" ");
  return (
    <span className="inline-flex items-stretch overflow-hidden rounded-md border-2 border-ink text-base font-bold">
      <span className="bg-ink px-2 text-white">{num}</span>
      {resto.length > 0 && <span className="bg-sol-soft px-2">{resto.join(" ")}</span>}
    </span>
  );
}

/** Única aclaración sobre la información de transporte (reemplaza las etiquetas por dato). */
export function NotaTransporte() {
  return (
    <p className="mt-3 text-base text-ink-soft">
      Paraderos y recorridos referenciales, recopilados desde Moovit. Los recorridos y tiempos de viaje pueden variar:
      para la información más actual, abra la ruta en Google Maps o Moovit.
    </p>
  );
}

/** Una alternativa de viaje como recorrido paso a paso. */
export function Ruta({ op, origen }: { op: Opcion; origen: string }) {
  const pasos = [
    { titulo: `Desde ${origen}`, cuerpo: op.tomarEn ? `Tómelo en ${op.tomarEn}.` : null },
    { titulo: MODO_LABEL[op.modo], cuerpo: null, lineas: op.lineas },
    op.bajarseEn ? { titulo: "Bájese en", cuerpo: op.bajarseEn } : null,
    { titulo: HOSPITAL.nombre, cuerpo: HOSPITAL.direccion },
  ].filter(Boolean) as { titulo: string; cuerpo: string | null; lineas?: string[] }[];

  return (
    <article className="rounded-2xl border border-line bg-white p-5">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-xl font-bold">{MODO_LABEL[op.modo]}</h3>
        <div className="flex items-center gap-2">
          {op.minutos && <span className="font-bold">{op.minutos} min aprox.</span>}
          {op.tarifa && <span className="text-ink-soft">{op.tarifa}</span>}
        </div>
      </div>
      <ol className="relative ml-2 border-l-4 border-azul/25">
        {pasos.map((p, i) => (
          <li key={i} className="relative pb-5 pl-6 last:pb-0">
            <span className={`absolute -left-[11px] top-1 h-[18px] w-[18px] rounded-full border-4 ${i === pasos.length - 1 ? "border-azul bg-azul" : "border-azul bg-white"}`} aria-hidden />
            <p className="font-bold">{p.titulo}</p>
            {p.lineas && p.lineas.length > 0 && <div className="mt-2 flex flex-wrap gap-2">{p.lineas.map((l) => <Linea key={l} texto={l} />)}</div>}
            {p.cuerpo && <p className="text-ink-soft">{p.cuerpo}</p>}
          </li>
        ))}
      </ol>
      {op.nota && <p className="mt-4 rounded-lg bg-mist px-3 py-2 text-base">{op.nota}</p>}
      <p className="mt-3 text-sm text-ink-soft">Fuente: {op.fuente}</p>
    </article>
  );
}

export function BotonesApps({ origen }: { origen?: string }) {
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <EnlaceApp href={mapsUrl(origen)} opcion={origen ? "google_maps" : "google_maps_ubicacion"} className="btn-primary py-4 text-lg sm:col-span-2">
        {origen ? "Ver ruta en transporte público (Google Maps)" : "Ruta desde donde estoy (Google Maps)"}
      </EnlaceApp>
      <EnlaceApp href={uberUrl()} opcion="uber" className="btn-secondary py-4 text-lg">Pedir un Uber</EnlaceApp>
      <EnlaceApp href={HOSPITAL.ubicateUrl} opcion="ubicate" className="btn-secondary py-4 text-lg">Colectivos en vivo (Ubícate)</EnlaceApp>
      <EnlaceApp href={HOSPITAL.moovitUrl} opcion="moovit" className="btn-secondary py-4 text-lg sm:col-span-2">Ver en Moovit</EnlaceApp>
    </div>
  );
}

/** Indicación al llegar (tótem), común a las páginas de transporte. */
export function AlLlegar({ texto }: { texto: string }) {
  if (!texto) return null;
  return (
    <section className="flex items-start gap-4 rounded-2xl border-2 border-sol bg-sol-soft p-5">
      <span aria-hidden className="mt-1 inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-ink text-xl font-bold text-white">i</span>
      <div>
        <h2 className="text-xl font-bold">Al llegar al hospital</h2>
        <p className="mt-1">{texto}</p>
      </div>
    </section>
  );
}

export function Paraderos() {
  return (
    <ul className="divide-y divide-line rounded-xl border border-line bg-white">
      {PARADEROS.map((p) => (
        <li key={p.nombre} className="px-4 py-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-bold">{p.nombre}</p>
          </div>
          <p className="text-base text-ink-soft">{p.distancia}</p>
          <div className="mt-2 flex flex-wrap gap-2">{p.lineas.map((l) => <Linea key={l} texto={l} />)}</div>
        </li>
      ))}
    </ul>
  );
}
