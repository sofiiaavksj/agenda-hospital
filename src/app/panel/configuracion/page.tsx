import { Encabezado, exigirSesion } from "../comun";
import { AdminContactos } from "../VistaConfiguracion";

export const metadata = { title: "Configuración del panel", robots: { index: false } };
export const dynamic = "force-dynamic";

/** Administración de teléfonos, separada de las estadísticas. */
export default async function Configuracion(props: { searchParams: Promise<{ ok?: string; error?: string }> }) {
  await exigirSesion();
  const sp = await props.searchParams;
  return (
    <div className="min-h-screen bg-mist">
      <Encabezado enConfiguracion />
      <main className="mx-auto max-w-4xl px-4 py-6 text-base sm:px-5 sm:py-8">
        <AdminContactos ok={sp.ok} error={sp.error} />
      </main>
    </div>
  );
}
