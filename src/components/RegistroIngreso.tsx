"use client";
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { registrar } from "@/lib/registro";

/**
 * Cuenta un ingreso por visita (pestaña del navegador), con el canal por el
 * que llegó: ?origen=qr (afiche), ?origen=sitio-hospital (banner) o el link del SMS.
 * No se cuenta el panel del hospital ni la página personal del recordatorio.
 */
export function RegistroIngreso() {
  const ruta = usePathname();
  useEffect(() => {
    if (!ruta || ruta.startsWith("/panel") || ruta.startsWith("/r/") || ruta.startsWith("/difusion")) return;
    try {
      if (sessionStorage.getItem("ingreso_registrado")) return;
      sessionStorage.setItem("ingreso_registrado", "1");
    } catch { /* sin almacenamiento: se registra igual */ }
    const p = new URLSearchParams(location.search);
    const origen = p.get("origen") ?? (p.get("fuente") === "sms" ? "sms" : undefined);
    registrar({ tipo: "ingreso", origen: origen ?? undefined });
  }, [ruta]);
  return null;
}
