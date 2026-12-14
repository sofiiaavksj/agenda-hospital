# Propuesta técnica: identificadores opacos en el link del SMS

**Estado:** propuesta para evaluar después de la presentación final. **No está implementada** y no cambia el funcionamiento actual de la plataforma ni la fórmula de Excel entregada al hospital.

## 1. Las dos alternativas

**A. Sistema actual: datos en el link.** La planilla del hospital arma un link con los datos de la cita:

```
https://agenda-hospital.vercel.app/c?n=ROSA&f=46405&h=8:00&e=LABORATORIO&l=ENTRADA%20PRINCIPAL
```

La página lee esos datos y completa el formulario. No hay que guardar nada antes de enviar el SMS.

**B. Alternativa: identificador opaco.** El link lleva sólo un código al azar, sin significado:

```
https://agenda-hospital.vercel.app/c/k7Qm2xPa9w
```

Antes de enviar los SMS, el hospital carga los datos de las citas (primer nombre, fecha, hora, especialidad y lugar) en la plataforma. Esa carga genera un código por cita, y la página recupera los datos con el código.

## 2. Comparación

| Criterio | A. Datos en el link (actual) | B. Identificador opaco |
|---|---|---|
| **Privacidad** | El primer nombre, la fecha, la especialidad y el lugar viajan visibles en el link. Pueden quedar en el historial del navegador, en capturas o en reenvíos. No incluye RUT ni teléfono. | El link no revela nada por sí solo. Los datos quedan guardados en la plataforma, protegidos y con fecha de borrado. |
| **Seguridad** | Cualquiera puede armar un link con datos falsos. El efecto es menor: sólo completa un formulario que la persona revisa. | Los códigos deben ser largos y al azar (al menos 10 caracteres), con vencimiento y límite de intentos para que no se puedan adivinar. |
| **Compatibilidad con Excel** | Total: una fórmula en la misma planilla. Requiere Excel de escritorio para Windows (función URLCODIF). | La fórmula ya no basta. Hay que subir la planilla a la plataforma (o integrar con el sistema de citas) y volver a descargarla con la columna de códigos. |
| **Largo del SMS** | El link suma entre 120 y 200 caracteres; el SMS puede enviarse en 2 o 3 partes. | El link suma unos 45 caracteres; el SMS suele caber en una sola parte. Esto puede bajar el costo si el proveedor cobra por parte. |
| **Costo y complejidad** | Ya está funcionando, sin costo adicional. | Requiere una pantalla de carga de planillas en el panel, validaciones, generación de códigos y su vencimiento. Estimación: 2 a 4 semanas de desarrollo y pruebas. No requiere servicios pagados. |
| **Cambio en el procedimiento del hospital** | Ninguno adicional: se agrega una columna con la fórmula. | Un paso más antes de cada envío: subir la planilla, esperar la validación y descargar los códigos. El funcionario debe recibir capacitación. |
| **Almacenamiento adicional** | Ninguno: los datos no se guardan si la persona no activa el recordatorio. | Se guardan los datos de **todas** las citas cargadas, aunque la persona nunca abra el link. Esto exige política de borrado (por ejemplo, 30 días después de la cita) y revisión según la Ley 19.628 y la Ley 21.719. |
| **Mantenimiento** | Bajo. El riesgo principal es que cambien las columnas de la planilla. | Medio. Hay que mantener la carga de archivos, los formatos aceptados, los vencimientos y el soporte cuando una carga falla. |
| **Medición** | La visita por SMS se registra en forma anónima. | Permite saber qué citas abrieron el link, lo que es más preciso pero también más invasivo. |

## 3. Recomendación según las condiciones actuales

**Mantener el sistema actual (A) por ahora.** El hospital ya lo validó, funciona con la planilla que usan hoy y no agrega pasos ni almacenamiento de datos de pacientes que no usan la plataforma.

**Conviene evaluar la alternativa (B) si se cumple alguna de estas condiciones:**

- El hospital integra la plataforma con su sistema de citas, de modo que la carga sea automática y no un paso manual.
- El costo del SMS por partes se vuelve relevante. El link corto ahorra 1 o 2 partes por mensaje.
- La asesoría jurídica del hospital pide que el link no muestre ningún dato de la cita.

**Mejora intermedia, de bajo costo, compatible con la fórmula actual:** quitar del link el lugar (`l`) y, si se acepta, la especialidad (`e`), y dejar que la persona los complete. Así el link es más corto y expone menos datos, sin cambiar el procedimiento.

## 4. Si se decide implementar B

1. Crear una tabla de citas precargadas (código, datos mínimos y vencimiento) con borrado automático.
2. Agregar en el panel una carga de planilla con vista previa y validación, y la descarga de la planilla con la columna de links.
3. Crear la ruta `/c/[código]` y mantener `/c?n=…` funcionando durante la transición, para no romper los SMS ya enviados.
4. Hacer pruebas con datos ficticios, revisar seguridad (largo del código, límite de intentos) y obtener la aprobación del hospital antes del primer envío real.
