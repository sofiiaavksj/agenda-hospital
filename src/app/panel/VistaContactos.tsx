import { formatoTelefono } from "@/data/contactos";
import { serie, lunesDe, type Fila, type Resumen } from "@/lib/estadisticas";
import { BarrasH, Columnas } from "@/components/panel/Graficos";
import { Advertencia, Indicador, Tarjeta, fmtPct, fmtFecha } from "./comun";

const NECESIDAD: Record<string, string> = { cancelar: "Cancelar su hora", cambiar: "Cambiar su hora", consultar: "Consultar", sin_indicar: "No indicó (llamó directamente)" };

export function DetalleContactos({ r, filas, agrupar, proteger = false }: { r: Resumen; filas: Fila[]; agrupar: (f: string) => string; proteger?: boolean }) {
  const c = r.contactos;
  const grupos = [...serie(filas, "contactos", agrupar).entries()].sort(([a], [b]) => a.localeCompare(b))
    .map(([clave, m]) => ({ clave, valores: { n: [...m.values()].reduce((s, v) => s + v, 0) } }));
  const conNecesidad = c.porNecesidad.filter((x) => x.k !== "sin_indicar").reduce((s, x) => s + x.n, 0);
  return (
    <div className="space-y-6">
      <dl className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Indicador titulo="Intentos de contacto" valor={String(c.clics)} detalle="clics en un botón «Llamar»" />
        <Indicador titulo="Visitas que intentaron llamar" valor={String(c.sesiones)} detalle="sesiones distintas, sin identificar a la persona" />
        <Indicador titulo="Servicio más solicitado" valor={c.porServicio[0] ? String(c.porServicio[0].n) : "—"} detalle={c.porServicio[0]?.k ?? "Sin registros"} />
        <Indicador titulo="Con necesidad indicada" valor={fmtPct(c.clics ? conNecesidad / c.clics : null)} detalle={`${conNecesidad} eligieron cancelar, cambiar o consultar antes de llamar`} />
      </dl>
      <Advertencia>La plataforma registra los clics en los botones de llamada. No puede saber si la llamada se realizó, si fue contestada o si se resolvió.</Advertencia>
      <div className="grid gap-6 lg:grid-cols-2">
        <Tarjeta titulo="Servicios más solicitados"><BarrasH total={c.clics} items={c.porServicio.map((x) => ({ label: x.k, n: x.n }))} /></Tarjeta>
        <Tarjeta titulo="Motivo de contacto" nota="Sólo cuando la persona eligió una opción en «¿Qué necesita hacer?». Elegirla no es obligatorio.">
          <BarrasH total={c.clics} items={c.porNecesidad.map((x) => ({ label: NECESIDAD[x.k] ?? x.k, n: x.n, texto: proteger && x.n < 3 ? "menos de 3" : undefined }))} />
        </Tarjeta>
        <Tarjeta titulo="Número seleccionado">
          <BarrasH total={c.clics} items={c.porNumero.map((x) => { const [n, s] = x.k.split("|"); return { label: `${formatoTelefono(n)} (${s})`, n: x.n }; })} />
        </Tarjeta>
        <Tarjeta titulo="Canal de acceso de quienes intentaron llamar">
          <BarrasH total={c.clics} items={r.canales.filter((x) => x.contactos > 0).map((x) => ({ label: x.label, n: x.contactos }))} />
        </Tarjeta>
      </div>
      <Tarjeta titulo="Evolución de los intentos de contacto">
        <Columnas titulo="Intentos de contacto por período" grupos={grupos} series={[{ clave: "n", label: "Intentos de contacto", color: "#1450C8" }]} />
      </Tarjeta>
    </div>
  );
}

export function VistaContactos({ datos, dias }: { datos: { filas: Fila[]; r: Resumen; desde: string; hasta: string }; dias: number }) {
  return (
    <div className="space-y-4">
      <p className="text-xl">Intentos de contacto en los últimos {dias} días ({fmtFecha(datos.desde)} al {fmtFecha(datos.hasta)}).</p>
      <DetalleContactos r={datos.r} filas={datos.filas} agrupar={dias <= 30 ? (f) => f : lunesDe} />
    </div>
  );
}
