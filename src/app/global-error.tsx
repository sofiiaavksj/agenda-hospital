"use client";

/** Último recurso si falla el marco general de la página. */
export default function GlobalError() {
  return (
    <html lang="es">
      <body style={{ fontFamily: "sans-serif", textAlign: "center", padding: "4rem 1.5rem", color: "#0F1D3A" }}>
        <h1>La página necesita recargarse</h1>
        <p>Puede que se haya actualizado mientras la tenía abierta.</p>
        <button onClick={() => window.location.reload()} style={{ marginTop: 16, padding: "12px 24px", fontSize: 18, background: "#1450C8", color: "#fff", border: 0, borderRadius: 12 }}>
          Recargar la página
        </button>
      </body>
    </html>
  );
}
