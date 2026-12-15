"use client";
import { useEffect } from "react";

/**
 * Si algo falla en el navegador (por ejemplo, la página estaba abierta mientras se
 * publicaba una versión nueva), se recarga sola una vez; si sigue fallando,
 * muestra un mensaje claro en vez de un error técnico.
 */
export default function Error({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    const desactualizada = /ChunkLoadError|Loading chunk|Failed to fetch dynamically imported module|Failed to find Server Action/i.test(`${error?.name} ${error?.message}`);
    try {
      if (desactualizada && !sessionStorage.getItem("recarga_automatica")) {
        sessionStorage.setItem("recarga_automatica", "1");
        window.location.reload();
      }
    } catch { /* sin almacenamiento */ }
  }, [error]);
  return (
    <main className="mx-auto max-w-xl px-5 py-16 text-center">
      <h1 className="text-2xl font-bold">La página necesita recargarse</h1>
      <p className="mt-3 text-lg text-ink-soft">Puede que se haya actualizado mientras la tenía abierta. Sus datos no se perdieron.</p>
      <div className="mt-6 flex flex-wrap justify-center gap-3">
        <button onClick={() => window.location.reload()} className="btn-primary px-6 py-3 text-lg">Recargar la página</button>
        <button onClick={() => reset()} className="btn-secondary px-6 py-3 text-lg">Intentar de nuevo</button>
      </div>
    </main>
  );
}
