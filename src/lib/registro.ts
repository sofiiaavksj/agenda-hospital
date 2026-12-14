/**
 * Envío de eventos anónimos desde el navegador. No espera respuesta ni bloquea
 * la acción del paciente (por ejemplo, la llamada se abre de inmediato).
 */
export interface Evento {
  tipo: "ingreso" | "formulario_inicio" | "contacto" | "transporte_opcion";
  servicio?: string; numero?: string; necesidad?: string; pagina?: string; detalle?: string; origen?: string;
}

export function registrar(e: Evento) {
  try {
    const cuerpo = JSON.stringify({ pagina: typeof location !== "undefined" ? location.pathname.slice(0, 40) : undefined, ...e });
    if (e.tipo !== "ingreso" && typeof navigator !== "undefined" && navigator.sendBeacon) {
      navigator.sendBeacon("/api/evento", new Blob([cuerpo], { type: "text/plain" }));
      return;
    }
    // El ingreso usa fetch para recibir las cookies de sesión y canal.
    fetch("/api/evento", { method: "POST", body: cuerpo, keepalive: true, credentials: "same-origin" }).catch(() => {});
  } catch { /* sin efecto */ }
}
