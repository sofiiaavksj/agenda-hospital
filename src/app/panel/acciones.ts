"use server";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { db } from "@/lib/supabase";
import { sesionValida } from "./comun";

const volver = (msg: string, error = false) => redirect(`/panel?tab=configuracion&${error ? "error" : "ok"}=${encodeURIComponent(msg)}#telefonos`);
const txt = (f: FormData, k: string, max: number) => String(f.get(k) ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const digitos = (v: string) => v.replace(/\D/g, "");

function leer(f: FormData) {
  const servicio = txt(f, "servicio", 80);
  const numero = digitos(txt(f, "numero", 30));
  const numero2 = digitos(txt(f, "numero2", 30)) || null;
  const categoria = ["administrativo", "orientacion", "emergencia"].includes(txt(f, "categoria", 20)) ? txt(f, "categoria", 20) : "administrativo";
  const necesidades = f.getAll("necesidades").map(String).filter((n) => ["cancelar", "cambiar", "consultar"].includes(n));
  const orden = Math.max(0, Math.min(999, Math.round(Number(txt(f, "orden", 4)) || 0)));
  if (servicio.length < 2) return { error: "Escriba el nombre del servicio." };
  if (!/^\d{3,12}$/.test(numero)) return { error: "El teléfono debe tener entre 3 y 12 dígitos (por ejemplo, 512336855)." };
  if (numero2 && !/^\d{3,12}$/.test(numero2)) return { error: "El segundo teléfono debe tener entre 3 y 12 dígitos." };
  return {
    fila: {
      servicio, numero, numero2, categoria, necesidades, orden,
      horario: txt(f, "horario", 140) || null, descripcion: txt(f, "descripcion", 220) || null,
      activo: f.get("activo") === "on", actualizado_en: new Date().toISOString(),
    },
  };
}

/** Crear o editar un teléfono. Sólo con sesión válida del panel (se verifica en el servidor). */
export async function guardarContacto(f: FormData) {
  if (!(await sesionValida())) redirect("/panel/ingresar");
  const { fila, error } = leer(f);
  if (!fila) return volver(error!, true);
  const id = txt(f, "id", 40);
  const sb = db();
  const { error: e } = id
    ? await sb.from("contactos").update(fila).eq("id", id)
    : await sb.from("contactos").insert(fila);
  if (e) return volver(`No se pudo guardar: ${e.message}`, true);
  revalidatePath("/informacion");
  return volver(id ? `Se actualizó «${fila.servicio}».` : `Se agregó «${fila.servicio}».`);
}

/** Activar o desactivar sin abrir el formulario completo. */
export async function cambiarActivo(f: FormData) {
  if (!(await sesionValida())) redirect("/panel/ingresar");
  const id = txt(f, "id", 40);
  const activo = f.get("activo") === "1";
  const { error } = await db().from("contactos").update({ activo, actualizado_en: new Date().toISOString() }).eq("id", id);
  if (error) return volver(`No se pudo cambiar: ${error.message}`, true);
  return volver(activo ? "Teléfono activado: ya se muestra a los pacientes." : "Teléfono desactivado: ya no se muestra a los pacientes.");
}
