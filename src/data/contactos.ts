/**
 * TELÉFONOS DEL HOSPITAL SAN PABLO DE COQUIMBO
 * =============================================
 * Los teléfonos se administran desde el panel (pestaña "Configuración").
 * Esta lista es la versión de respaldo: se usa sólo si la tabla de contactos
 * aún no existe en la base de datos o no se puede leer.
 *
 * Fuentes: área de comunicaciones del hospital (afiches OIRS, Banco de Sangre
 * y Salud Responde, diciembre de 2026) y números entregados por el hospital
 * para agendamiento.
 */

export type Necesidad = "cancelar" | "cambiar" | "consultar";
export type Categoria = "administrativo" | "orientacion" | "emergencia";

export interface Contacto {
  id: string;
  servicio: string;
  numero: string;
  numero2?: string | null;
  horario?: string | null;
  descripcion?: string | null;
  categoria: Categoria;
  necesidades: Necesidad[];
  activo: boolean;
  orden: number;
}

export const NECESIDADES: Record<Necesidad, { titulo: string; ayuda: string }> = {
  cancelar: { titulo: "Cancelar mi hora", ayuda: "Llame al número de su tipo de hora. Avise con al menos 72 horas (3 días) de anticipación: así otro paciente puede usar esa hora." },
  cambiar: { titulo: "Cambiar mi hora", ayuda: "Llame al número de su tipo de hora y pida una nueva fecha. Si ya tenía un recordatorio aquí, desactívelo y cree uno nuevo con la fecha nueva." },
  consultar: { titulo: "Consultar por mi hora o atención", ayuda: "Elija el servicio que corresponde a su consulta." },
};

export const CATEGORIAS: Record<Categoria, string> = {
  administrativo: "Teléfonos del hospital",
  orientacion: "Orientación de salud",
  emergencia: "Emergencias",
};

export const CONTACTOS_BASE: Contacto[] = [
  { id: "nuevas", orden: 1, servicio: "Agendamiento de consultas nuevas", numero: "512336855", categoria: "administrativo",
    descripcion: "Si es su primera hora con una especialidad: para cancelar, cambiar o consultar por esa hora.", necesidades: ["cancelar", "cambiar", "consultar"], activo: true },
  { id: "repetidas", orden: 2, servicio: "Agendamiento de controles (consultas repetidas)", numero: "512336336", categoria: "administrativo",
    descripcion: "Si ya se atiende en esa especialidad: para cancelar, cambiar o consultar por esa hora.", necesidades: ["cancelar", "cambiar", "consultar"], activo: true },
  { id: "ambulatoria", orden: 3, servicio: "Consultas de atención ambulatoria (OIRS)", numero: "512336288", numero2: "512687038", categoria: "administrativo",
    horario: "Lunes a viernes, 08:00 a 16:00", descripcion: "Dudas sobre policlínicos, exámenes y atención ambulatoria.", necesidades: ["consultar"], activo: true },
  { id: "hospitalizacion", orden: 4, servicio: "Consultas de áreas de hospitalización (OIRS)", numero: "512336702", numero2: "512336703", categoria: "administrativo",
    horario: "Lunes a viernes 08:00 a 18:00; sábados, domingos y festivos 09:00 a 18:00", descripcion: "Información sobre pacientes hospitalizados.", necesidades: ["consultar"], activo: true },
  { id: "banco-sangre", orden: 5, servicio: "Banco de Sangre: agendar donación", numero: "512336169", categoria: "administrativo",
    horario: "09:00 a 13:30", descripcion: "Para donar sangre. Ingreso por Avenida Videla.", necesidades: [], activo: true },
  { id: "salud-responde", orden: 6, servicio: "Salud Responde (Ministerio de Salud)", numero: "6003607777", categoria: "orientacion",
    horario: "Todos los días, las 24 horas", descripcion: "Orientación de salud con profesionales, en todo el país.", necesidades: [], activo: true },
  { id: "samu", orden: 7, servicio: "Ambulancia (SAMU)", numero: "131", categoria: "emergencia", horario: "Las 24 horas", descripcion: "Emergencias médicas.", necesidades: [], activo: true },
];

/** "512336855" → "51 233 6855"; "6003607777" → "600 360 7777"; "131" → "131". */
export function formatoTelefono(n: string) {
  const d = n.replace(/\D/g, "");
  if (d.length === 9 && d.startsWith("9")) return `9 ${d.slice(1, 5)} ${d.slice(5)}`;
  if (d.length === 9) return `${d.slice(0, 2)} ${d.slice(2, 5)} ${d.slice(5)}`;
  if (d.length === 10 && d.startsWith("600")) return `600 ${d.slice(3, 6)} ${d.slice(6)}`;
  return d;
}

/** Enlace para llamar desde el celular. Números de 9 dígitos llevan +56. */
export function enlaceLlamar(n: string) {
  const d = n.replace(/\D/g, "");
  return d.length === 9 ? `tel:+56${d}` : `tel:${d}`;
}

/** Contactos activos, ordenados. */
export function ordenar(lista: Contacto[]) {
  return lista.filter((c) => c.activo && /^\d{3,12}$/.test(c.numero)).sort((a, b) => a.orden - b.orden);
}

/** Contactos para cancelar o cambiar una hora (los de agendamiento). */
export const paraNecesidad = (lista: Contacto[], n: Necesidad) => ordenar(lista).filter((c) => c.necesidades.includes(n));

/** Compatibilidad: lista de respaldo activa. */
export const telefonosActivos = () => ordenar(CONTACTOS_BASE);
