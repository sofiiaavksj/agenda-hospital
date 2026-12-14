import "server-only";
import { db } from "./supabase";
import { CONTACTOS_BASE, ordenar, type Contacto, type Necesidad } from "@/data/contactos";

const NEC: Necesidad[] = ["cancelar", "cambiar", "consultar"];

/**
 * Teléfonos vigentes. Se leen de la tabla "contactos" (administrada desde el
 * panel). Si la tabla aún no existe o falla la lectura, se usa la lista de
 * respaldo, para que la página nunca quede sin teléfonos.
 */
export async function obtenerContactos(opciones: { incluirInactivos?: boolean } = {}): Promise<{ lista: Contacto[]; desdeBase: boolean }> {
  try {
    const { data, error } = await db().from("contactos").select("*").order("orden").order("servicio");
    if (error || !data || data.length === 0) throw error ?? new Error("sin contactos");
    const lista: Contacto[] = data.map((c: any) => ({
      id: c.id, servicio: c.servicio, numero: c.numero, numero2: c.numero2, horario: c.horario, descripcion: c.descripcion,
      categoria: c.categoria, necesidades: (c.necesidades ?? []).filter((n: string) => (NEC as string[]).includes(n)),
      activo: c.activo, orden: c.orden,
    }));
    return { lista: opciones.incluirInactivos ? lista : ordenar(lista), desdeBase: true };
  } catch {
    return { lista: ordenar(CONTACTOS_BASE), desdeBase: false };
  }
}
