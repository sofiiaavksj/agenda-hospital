"use client";
import { registrar } from "@/lib/registro";

/** Enlace a una aplicación de transporte que cuenta (sin datos personales) qué opción se usó. */
export function EnlaceApp({ href, opcion, className, children }: { href: string; opcion: string; className?: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={className}
      onClick={() => registrar({ tipo: "transporte_opcion", detalle: opcion })}>
      {children}
    </a>
  );
}
