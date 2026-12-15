import { describe, it, expect } from "vitest";
import { planificar, normalizarCelular, normalizarCorreo, ocultarContacto } from "@/lib/agenda";
import { ORIGENES, mapsUrl, origenPorId } from "@/data/transporte";
import { redactar } from "@/lib/mensajes";

const fmt = (d: Date) => new Intl.DateTimeFormat("sv-SE", { timeZone: "America/Santiago", dateStyle: "short", timeStyle: "short" }).format(d);

describe("programación de avisos", () => {
  const ahora = new Date("2026-11-09T15:00:00Z"); // lunes 12:00 en Chile
  const cita = new Date("2026-11-13T13:30:00Z");  // viernes 10:30 en Chile

  it("respeta el rango horario y los avisos elegidos", () => {
    const plan = planificar(cita, "noche", ["dos_dias", "un_dia", "mismo_dia"], ahora);
    const m = Object.fromEntries(plan.map((p) => [p.tipo, fmt(p.enviarEn)]));
    expect(m.confirmacion).toBe("2026-11-09 12:00");
    expect(m.dos_dias).toBe("2026-11-11 19:00");
    expect(m.un_dia).toBe("2026-11-12 19:00");
    expect(m.mismo_dia).toBe("2026-11-13 07:30");
    expect(m.post_cita).toBe("2026-11-13 13:30");
  });

  it("el aviso del mismo día no sale antes de las 7:00 ni demasiado cerca de la cita", () => {
    const temprano = new Date("2026-11-13T11:30:00Z"); // 08:30 local
    const p = planificar(temprano, "manana", ["mismo_dia"], ahora).find((x) => x.tipo === "mismo_dia")!;
    expect(fmt(p.enviarEn)).toBe("2026-11-13 07:00");
    const muyTemprano = new Date("2026-11-13T10:30:00Z"); // 07:30 local: no hay tiempo
    expect(planificar(muyTemprano, "manana", ["mismo_dia"], ahora).some((x) => x.tipo === "mismo_dia")).toBe(false);
  });

  it("no programa avisos que ya pasaron", () => {
    const manana = new Date("2026-11-10T14:00:00Z"); // martes 11:00
    const tipos = planificar(manana, "manana", ["dos_dias", "un_dia"], ahora).map((p) => p.tipo);
    expect(tipos).not.toContain("dos_dias");
    expect(tipos).not.toContain("un_dia"); // hoy 09:00 ya pasó
  });

  it("la pregunta posterior a una cita tardía pasa al día siguiente", () => {
    const tarde = new Date("2026-11-13T21:00:00Z"); // 18:00 local
    const p = planificar(tarde, "tarde", [], ahora).find((x) => x.tipo === "post_cita")!;
    expect(fmt(p.enviarEn)).toBe("2026-11-14 10:00");
  });
});

describe("contacto", () => {
  it("acepta celulares chilenos y extranjeros", () => {
    expect(normalizarCelular("9 1234 5678")).toBe("+56912345678");
    expect(normalizarCelular("+56 9 1234-5678")).toBe("+56912345678");
    expect(normalizarCelular("+58 412 1234567")).toBe("+584121234567");
    expect(normalizarCelular("+56 2 2345 6789")).toBeNull(); // teléfono fijo chileno
    expect(normalizarCelular("12345")).toBeNull();
  });
  it("valida correos y oculta datos", () => {
    expect(normalizarCorreo(" Ana@Correo.CL ")).toBe("ana@correo.cl");
    expect(normalizarCorreo("ana@correo")).toBeNull();
    expect(ocultarContacto("+56912345678")).toBe("+569•••••678");
    expect(ocultarContacto("ana@correo.cl")).toBe("an•@correo.cl");
  });
});

describe("guía de transporte", () => {
  it("cada origen tiene id único y al menos una opción con fuente", () => {
    const ids = ORIGENES.map((o) => o.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const o of ORIGENES) {
      expect(o.opciones.length).toBeGreaterThan(0);
      for (const op of o.opciones) expect(op.fuente.length).toBeGreaterThan(0);
    }
    expect(origenPorId("parte-alta")?.nombre).toBe("Parte Alta");
  });
  it("arma el enlace de Google Maps en transporte público", () => {
    expect(mapsUrl()).toContain("travelmode=transit");
    expect(mapsUrl()).not.toContain("origin=");
    expect(mapsUrl("La Serena")).toContain("origin=La+Serena");
  });
});

describe("mensajes", () => {
  it("incluyen enlaces de gestión y transporte", () => {
    const { texto } = redactar("un_dia", {
      hospital: "Hospital San Pablo de Coquimbo", nombre: "Rosa Pérez", citaEn: "2026-11-13T13:30:00Z",
      especialidad: "Cardiología", enlaceGestion: "https://x/r/abc", enlaceTransporte: "https://x/como-llegar/parte-alta",
    });
    expect(texto).toContain("Hola Rosa.");
    expect(texto).toContain("10:30");
    expect(texto).toContain("https://x/como-llegar/parte-alta");
    expect(texto).toContain("https://x/r/abc");
  });
});

import { leerPrellenado, leerFecha, leerHora, suavizarMayusculas } from "@/lib/prellenado";
import { completarDireccion } from "@/data/transporte";
import { googleCalendarUrl } from "@/lib/calendario";
import { MOTIVOS_ANTES, MOTIVOS_DESPUES } from "@/lib/motivos";

describe("link dinámico del SMS", () => {
  it("lee los datos de la planilla del hospital", () => {
    const p = leerPrellenado({
      n: "ROSA ELENA", f: "2026-11-23", h: "08:00", e: "LABORATORIO",
      l: "Presentarse en: ENTRADA POR PUERTA PRINCIPAL, CALLE DR. MOUKARZEL",
    });
    expect(p).toEqual({
      nombre: "Rosa", fecha: "2026-11-23", hora: "08:00", especialidad: "Laboratorio",
      lugar: "Entrada por Puerta Principal, Calle Dr. Moukarzel",
    });
  });
  it("acepta nombres largos y distintos formatos de fecha y hora", () => {
    expect(leerPrellenado({ nombre: "maría", fecha: "23/11/2026", hora: "8:30" })).toMatchObject({ nombre: "María", fecha: "2026-11-23", hora: "08:30" });
    expect(leerFecha("46349")).toBe("2026-11-23");      // número de serie de Excel
    expect(leerHora("0,375")).toBe("09:00");            // fracción de día de Excel
    expect(leerHora("0930")).toBe("09:30");
    expect(leerFecha("31/02/2026")).toBeUndefined();   // fecha imposible
    expect(leerHora("25:00")).toBeUndefined();
  });
  it("ignora datos que no deben venir en el link", () => {
    const p = leerPrellenado({ rut: "12345678-5", telefono: "+56911111111", n: "Ana123" });
    expect(p).toEqual({ nombre: "Ana", fecha: undefined, hora: undefined, especialidad: undefined, lugar: undefined });
  });
  it("no altera textos que no vienen en mayúsculas", () => {
    expect(suavizarMayusculas("Box 4, 2° piso")).toBe("Box 4, 2° piso");
  });
});

describe("cambios del hospital", () => {
  it("completa la dirección con la región si falta la comuna", () => {
    expect(completarDireccion("Los Pescadores 1234")).toBe("Los Pescadores 1234, Región de Coquimbo, Chile");
    expect(completarDireccion("Av. del Mar 500, La Serena")).toBe("Av. del Mar 500, La Serena, Chile");
  });
  it("arma el evento de Google Calendar en hora UTC", () => {
    const url = googleCalendarUrl({ titulo: "Hora médica", inicio: new Date("2026-11-23T11:00:00Z"), lugar: "Hospital", detalle: "Tótem" });
    expect(url).toContain("action=TEMPLATE");
    expect(url).toContain("dates=20261123T110000Z%2F20261123T120000Z");
  });
  it("el olvido sólo se pregunta después de la cita", () => {
    expect(MOTIVOS_ANTES).not.toContain("olvido");
    expect(MOTIVOS_DESPUES).toContain("olvido");
  });
  it("el aviso del día incluye la indicación del tótem", () => {
    const { texto } = redactar("mismo_dia", {
      hospital: "Hospital", citaEn: "2026-11-23T11:00:00Z", enlaceGestion: "g", enlaceTransporte: "t",
      totem: "Al llegar, acérquese al tótem de atención.",
    });
    expect(texto).toContain("tótem de atención");
  });
});

import { sugerenciasDesdePhoton, numeroEn } from "@/lib/direcciones";

describe("buscador de direcciones", () => {
  const photon = {
    features: [
      { properties: { type: "street", name: "Avenida Costanera", city: "Coquimbo", district: "Centro" }, geometry: { coordinates: [-71.33, -29.97] as [number, number] } },
      { properties: { type: "house", name: "Mallplaza La Serena", street: "Avenida Alberto Solari", housenumber: "1400", city: "La Serena" }, geometry: { coordinates: [-71.25, -29.91] as [number, number] } },
      { properties: { type: "house", street: "Los Pescadores", housenumber: "1234", city: "Coquimbo" }, geometry: { coordinates: [-71.34, -29.95] as [number, number] } },
      { properties: { type: "street", name: "Avenida Costanera", city: "Coquimbo", district: "Centro" }, geometry: { coordinates: [-71.331, -29.971] as [number, number] } },
    ],
  };
  it("arma títulos legibles y agrega el número escrito a una calle", () => {
    const s = sugerenciasDesdePhoton(photon, "avenida costanera 500");
    expect(s.map((x) => x.titulo)).toEqual(["Avenida Costanera 500", "Mallplaza La Serena", "Los Pescadores 1234"]);
    expect(s[0]).toMatchObject({ detalle: "Centro, Coquimbo", texto: "Avenida Costanera 500, Coquimbo, Chile" });
    expect(s[1]).toMatchObject({ detalle: "Avenida Alberto Solari 1400, La Serena", texto: "Mallplaza La Serena, Avenida Alberto Solari 1400, La Serena, Chile" });
  });
  it("detecta el número de casa y tolera respuestas vacías", () => {
    expect(numeroEn("avenida costanera 500")).toBe("500");
    expect(sugerenciasDesdePhoton({}, "x")).toEqual([]);
  });
});

import { horaSalida, minutosViaje, HOSPITAL_COORD, VIAJE_SIN_DATOS } from "@/lib/salida";
import { leerLlevar, listaLlevar, textoLlevar } from "@/lib/llevar";
import { formatoTelefono, enlaceLlamar, telefonosActivos } from "@/data/contactos";
import { COORD_SECTORES } from "@/data/transporte";

describe("hora recomendada de salida", () => {
  it("resta el viaje y los 20 minutos de admisión", () => {
    expect(horaSalida("08:30", 40)).toEqual({ hora: "07:30", diaAnterior: false });
    expect(horaSalida("00:10", 30)).toEqual({ hora: "23:20", diaAnterior: true });
    expect(horaSalida("25:00", 30)).toBeNull();
    expect(horaSalida("", 30)).toBeNull();
  });
  it("estima más tiempo desde más lejos, en múltiplos de 5", () => {
    const cerca = minutosViaje(COORD_SECTORES["coquimbo-centro"]);
    const lejos = minutosViaje(COORD_SECTORES["la-serena-centro"]);
    expect(cerca).toBeGreaterThanOrEqual(15);
    expect(lejos).toBeGreaterThan(cerca);
    expect(lejos).toBeLessThanOrEqual(90);
    expect(lejos % 5).toBe(0);
    expect(minutosViaje(HOSPITAL_COORD)).toBe(15);
    expect(minutosViaje(null)).toBe(VIAJE_SIN_DATOS);
  });
});

describe("qué llevar", () => {
  it("acepta sólo opciones conocidas más un texto libre", () => {
    expect(leerLlevar(["Resultados de exámenes", "<script>"], "  ir en\nayunas ")).toBe("Resultados de exámenes; Ir en ayunas");
    expect(leerLlevar([], " ")).toBeNull();
  });
  it("siempre recuerda la cédula", () => {
    expect(listaLlevar(null)).toEqual(["Cédula de identidad"]);
    expect(textoLlevar("Resultados de exámenes; Orden médica o interconsulta"))
      .toBe("cédula de identidad, resultados de exámenes y orden médica o interconsulta");
  });
  it("aparece en los avisos", () => {
    const { texto } = redactar("un_dia", { hospital: "Hospital", citaEn: "2026-11-23T11:00:00Z", enlaceGestion: "g", enlaceTransporte: "t", llevar: "Resultados de exámenes" });
    expect(texto).toContain("No olvide: cédula de identidad y resultados de exámenes.");
  });
});

describe("teléfonos del hospital", () => {
  it("formatea y arma el enlace para llamar", () => {
    expect(formatoTelefono("512336855")).toBe("51 233 6855");
    expect(enlaceLlamar("512336855")).toBe("tel:+56512336855");
    expect(formatoTelefono("6003607777")).toBe("600 360 7777");
    expect(enlaceLlamar("131")).toBe("tel:131");
    expect(telefonosActivos().slice(0, 2).map((t) => t.numero)).toEqual(["512336855", "512336336"]);
    expect(telefonosActivos().map((t) => t.numero)).toContain("512336288");
  });
});

import { agregarDiario, resumir, resultado, normalizarEspecialidad, protegido, limpiarComentario, type DatosCrudos } from "@/lib/estadisticas";
import { datosEjemplo } from "@/lib/ejemplo";

describe("estadísticas del panel", () => {
  const ahora = new Date("2026-11-20T15:00:00Z");
  const base = { creado_en: "2026-11-01T12:00:00Z", canal: "email", rango: "tarde", especialidad: "Cardiología", anulado_en: null, no_asistira_en: null, asistio: null as boolean | null };
  const vacio: DatosCrudos = { recordatorios: [], eventos: [], consultas: [], visitas: [], mensajes: [] };
  it("clasifica cada cita en un resultado, sin contar las sin respuesta como asistencias", () => {
    expect(resultado({ ...base, cita_en: "2026-11-10T12:00:00Z", asistio: true }, ahora)).toBe("asistio");
    expect(resultado({ ...base, cita_en: "2026-11-10T12:00:00Z", asistio: false }, ahora)).toBe("no_asistio");
    expect(resultado({ ...base, cita_en: "2026-11-10T12:00:00Z" }, ahora)).toBe("sin_respuesta");
    expect(resultado({ ...base, cita_en: "2026-11-25T12:00:00Z" }, ahora)).toBeNull();
    expect(resultado({ ...base, cita_en: "2026-11-10T12:00:00Z", anulado_en: "2026-11-05T12:00:00Z" }, ahora)).toBeNull();
  });
  it("14 citas con 2 respuestas: la asistencia informada usa 2 como denominador, no 14", () => {
    const recs = Array.from({ length: 14 }, (_, i) => ({ ...base, cita_en: `2026-11-${String(5 + i).padStart(2, "0")}T12:00:00Z`, asistio: i < 2 ? true : null }));
    const r = resumir(agregarDiario({ ...vacio, recordatorios: recs }, "2026-10-01", "2026-11-20", ahora));
    expect(r.citasTotal).toBe(14);
    expect(r.citas).toEqual({ asistio: 2, aviso: 0, no_asistio: 0, sin_respuesta: 12 });
    expect(r.respondieron).toBe(2);
    expect(r.tasaRespuesta).toBeCloseTo(2 / 14);
  });
  it("separa avisos anticipados (con 72 h o más) de las inasistencias sin aviso", () => {
    const recs = [
      { ...base, cita_en: "2026-11-15T12:00:00Z", no_asistira_en: "2026-11-10T12:00:00Z", motivo: "transporte" },
      { ...base, cita_en: "2026-11-15T12:00:00Z", no_asistira_en: "2026-11-14T12:00:00Z", motivo: "laboral" },
      { ...base, cita_en: "2026-11-16T12:00:00Z", asistio: false, motivo: "olvido", asistio_respondido_en: "2026-11-16T16:00:00Z" },
    ];
    const r = resumir(agregarDiario({ ...vacio, recordatorios: recs }, "2026-11-01", "2026-11-20", ahora));
    expect(r.avisos).toEqual({ total: 2, con72: 1, menos72: 1 });
    expect(r.citas.aviso).toBe(2);
    expect(r.citas.no_asistio).toBe(1);
    expect(r.motivos.find((m) => m.motivo === "olvido")).toMatchObject({ antes: 0, despues: 1 });
    expect(r.motivos.find((m) => m.motivo === "transporte")).toMatchObject({ antes: 1, despues: 0 });
  });
  it("calcula la tasa de activación con sesiones de la misma visita y no cuenta visitas repetidas", () => {
    const ev = (sesion: string, canal: string, tipo = "ingreso") => ({ creado_en: "2026-11-18T13:00:00Z", tipo, sesion, canal });
    const datos: DatosCrudos = { ...vacio,
      eventos: [ev("a", "sms"), ev("a", "sms"), ev("b", "sms"), ev("c", "qr"), ev("d", "qr"), ev("a", "sms", "formulario_inicio")],
      recordatorios: [{ ...base, creado_en: "2026-11-18T13:05:00Z", cita_en: "2026-11-25T12:00:00Z", sesion: "a", canal_acceso: "sms" }],
    };
    const r = resumir(agregarDiario(datos, "2026-11-01", "2026-11-20", ahora));
    const sms = r.canales.find((c) => c.canal === "sms")!, qr = r.canales.find((c) => c.canal === "qr")!;
    expect(sms).toMatchObject({ ingresos: 2, formularios: 1, sesionesActivaron: 1, activaciones: 1 });
    expect(sms.tasaActivacion).toBeCloseTo(0.5);
    expect(qr.tasaActivacion).toBe(0);
    expect(r.ingresos).toBe(4);
  });
  it("suma períodos desde conteos, no promediando porcentajes", () => {
    const filas = [
      { fecha: "2026-11-01", metrica: "ingresos", dimension: "sms", valor: 1 }, { fecha: "2026-11-01", metrica: "sesiones_activaron", dimension: "sms", valor: 1 },
      { fecha: "2026-11-02", metrica: "ingresos", dimension: "sms", valor: 99 }, { fecha: "2026-11-02", metrica: "sesiones_activaron", dimension: "sms", valor: 0 },
    ];
    expect(resumir(filas).tasaActivacion).toBeCloseTo(1 / 100); // no (100 % + 0 %) / 2
  });
  it("unifica especialidades escritas distinto y protege desgloses pequeños", () => {
    expect(normalizarEspecialidad(" CARDIOLOGIA ")).toBe("Cardiología");
    expect(normalizarEspecialidad("cardiología")).toBe("Cardiología");
    expect(normalizarEspecialidad("LABORATORIO")).toBe("Examen de laboratorio");
    expect(normalizarEspecialidad("Broncopulmonar")).toBe(normalizarEspecialidad("BRONCOPULMONAR"));
    expect(protegido(2)).toBe("menos de 3");
    expect(protegido(0)).toBe("0");
    expect(protegido(5)).toBe("5");
    expect(limpiarComentario("llámenme al +56 9 1234 5678 o a ana@correo.cl")).toBe("llámenme al [número] o a [correo]");
  });
  it("los datos de ejemplo siguen la encuesta: el olvido es la primera causa", () => {
    const d = datosEjemplo(ahora, 120);
    const r = resumir(agregarDiario(d, "2026-07-01", "2026-11-20", ahora));
    expect(r.citasTotal).toBeGreaterThan(100);
    expect(r.motivos[0].motivo).toBe("olvido");
  });
  it("programa el aviso de 4 días antes, para alcanzar a avisar con 72 horas", () => {
    const plan = planificar(new Date("2026-12-20T12:00:00Z"), "manana", ["cuatro_dias", "un_dia"], new Date("2026-12-01T12:00:00Z"));
    const cuatro = plan.find((p) => p.tipo === "cuatro_dias")!;
    expect((new Date("2026-12-20T12:00:00Z").getTime() - cuatro.enviarEn.getTime()) / 3_600_000).toBeGreaterThan(72);
  });
});

import { mensajeCompartir, enlaceWhatsapp } from "@/lib/compartir";

describe("avisar a un familiar o cuidador", () => {
  const d = { nombre: "Rosa Pérez", citaEn: "2026-11-24T12:15:00Z", especialidad: "Cardiología", lugar: "Policlínico, 2° piso", llevar: "Resultados de exámenes", hospital: "Hospital San Pablo de Coquimbo", totem: "Acérquese al tótem.", enlaceLlegar: "https://x/como-llegar?hora=09:15" };
  it("arma el mensaje en primera persona o para otra persona", () => {
    const yo = mensajeCompartir({ ...d, quien: "yo" });
    expect(yo).toContain("tengo hora de Cardiología en el Hospital San Pablo de Coquimbo");
    expect(yo).toContain("a las 09:15");
    expect(yo).toContain("*Debo llevar:* cédula de identidad y resultados de exámenes.");
    expect(yo).not.toMatch(/\p{Extended_Pictographic}/u);
    expect(yo).toContain("*Lugar:* Policlínico, 2° piso.");
    const otra = mensajeCompartir({ ...d, quien: "otra" });
    expect(otra).toContain("Rosa tiene hora de Cardiología");
    expect(otra).not.toContain("/r/");
  });
  it("abre WhatsApp con el texto codificado", () => {
    expect(enlaceWhatsapp("Hola & chao")).toBe("https://wa.me/?text=Hola%20%26%20chao");
  });
  it("el link del SMS puede traer qué llevar", () => {
    expect(leerPrellenado({ ll: "EXAMENES DE SANGRE" }).llevar).toBe("Examenes de sangre");
  });
});

import { uberUrl } from "@/data/transporte";

describe("Uber", () => {
  it("lleva al hospital desde el punto elegido o desde la ubicación actual", () => {
    const con = new URL(uberUrl({ lat: -29.9, lon: -71.25, texto: "Mallplaza La Serena" }));
    expect(con.origin + con.pathname).toBe("https://m.uber.com/ul/");
    expect(con.searchParams.get("pickup[latitude]")).toBe("-29.9");
    expect(con.searchParams.get("dropoff[nickname]")).toContain("Hospital San Pablo");
    expect(new URL(uberUrl()).searchParams.get("pickup")).toBe("my_location");
  });
});

import ExcelJS from "exceljs";
import { crearExcel } from "@/lib/excel";

describe("Excel del panel", () => {
  it("tiene las 7 hojas y los mismos indicadores que el panel, sin datos personales", async () => {
    const ahora = new Date("2026-12-14T15:00:00Z");
    const d = datosEjemplo(ahora, 40);
    const filas = agregarDiario(d, "2026-11-15", "2026-12-14", ahora);
    const r = resumir(filas);
    const buf = await crearExcel({ r, filas, desde: "2026-11-15", hasta: "2026-12-14", dias: 30, ejemplo: true, generado: ahora });
    const wb = new ExcelJS.Workbook();
    await wb.xlsx.load(buf);
    expect(wb.worksheets.map((w) => w.name)).toEqual(["1. Resumen general", "2. Utilización y canales", "3. Asistencia y especialidad", "4. Motivos", "5. Contactos", "6. Transporte", "7. Funcionamiento"]);
    const res = wb.getWorksheet("1. Resumen general")!;
    const valor = (indicador: string) => { let v: unknown; res.eachRow((row) => { if (row.getCell(1).value === indicador) v = row.getCell(2).value; }); return v; };
    expect(valor("Ingresos a la plataforma")).toBe(r.ingresos);
    expect(valor("Recordatorios activados")).toBe(r.activaciones);
    expect(valor("Avisos anticipados de no asistencia")).toBe(r.avisos.total);
    expect(valor("Intentos de contacto")).toBe(r.contactos.clics);
    expect(valor("Citas transcurridas")).toBe(r.citasTotal);
    expect(String(res.getCell("A3").value)).toContain("EJEMPLO");
    const todo = wb.worksheets.map((w) => { const t: string[] = []; w.eachRow((row) => row.eachCell((c) => t.push(String(c.value)))); return t.join(" "); }).join(" ");
    expect(todo).not.toMatch(/@|Pedí la hora|Tuve que cuidar/); // sin correos ni comentarios
    const diario = wb.getWorksheet("2. Utilización y canales")!;
    let suma = 0; diario.eachRow((row) => { if (/^\d{2}-\d{2}-\d{4}$/.test(String(row.getCell(1).value))) suma += Number(row.getCell(6).value); });
    expect(suma).toBe(r.ingresos); // los conteos diarios suman el total del panel
  });
});
