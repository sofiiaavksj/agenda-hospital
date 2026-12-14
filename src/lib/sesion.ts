/**
 * Sesión anónima y canal de acceso.
 * - "sid": identificador al azar, sin relación con la persona. Sirve para contar
 *   visitas distintas y calcular tasas sin que las visitas repetidas las distorsionen.
 * - "canal": por dónde llegó la persona en esta visita (link del SMS, QR del afiche,
 *   sitio web del hospital u otro). Dura 12 horas.
 */
export const COOKIE_SID = "sid";
export const COOKIE_CANAL = "canal";
export const CANALES_ACCESO = ["sms", "qr", "sitio-hospital", "otro"] as const;
export type CanalAcceso = (typeof CANALES_ACCESO)[number];
export const OPCIONES_COOKIE = { httpOnly: true, sameSite: "lax" as const, path: "/", maxAge: 60 * 60 * 12 };

export const esCanal = (v: unknown): v is CanalAcceso => typeof v === "string" && (CANALES_ACCESO as readonly string[]).includes(v);
export const esSid = (v: unknown): v is string => typeof v === "string" && /^[a-f0-9-]{16,40}$/.test(v);
export const nuevoSid = () => crypto.randomUUID();

export const TIPOS_EVENTO = ["ingreso", "formulario_inicio", "contacto", "transporte_opcion"] as const;
export type TipoEvento = (typeof TIPOS_EVENTO)[number];
