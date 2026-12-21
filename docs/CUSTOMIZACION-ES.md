# Personalización de Cafetería Humilde Tickets

Esta adaptación conserva la base de MSK Ticket Bot y añade controles específicos para Cafetería Humilde. El idioma de los mensajes del bot y el idioma del dashboard son independientes.

## Tipos de tickets

Cada entrada de `ticketTypes` incluye `enabled`:

- `true`: aparece en el panel y se puede abrir.
- `false`: deja de aparecer en las opciones de apertura, pero conserva preguntas, roles, categoría, color y mensajes.
- Si el campo no existe en una configuración anterior, el tipo sigue activo por compatibilidad.

No elimines un tipo solo para pausarlo. Desactívalo desde el editor de configuración.

### Panel de apertura

Se recomienda `panel.interactionType: "BUTTON"` para que cada persona vea un selector privado con los tipos que realmente puede abrir. La comprobación de acceso se vuelve a ejecutar al seleccionar el tipo y al crear el ticket. El modo `SELECT_MENU` publica los nombres de todos los tipos habilitados directamente en el panel; aunque el bot rechaza una selección no autorizada, no oculta esos nombres por usuario.

El comando `/setup` publica el panel en `openTicketChannelId`. Si ya existe un panel guardado en ese canal, lo actualiza en lugar de duplicarlo. Si cambias el canal configurado, publica primero el nuevo panel, guarda su referencia y luego intenta retirar el anterior. Si `panel.autoUpdateOnStart` está activo, el bot actualiza ese mismo mensaje después de reiniciar.

### Preguntas y formularios

Cada tipo puede definir hasta **5 preguntas** (límite de los modales de Discord). Cada pregunta admite:

- `label`: texto visible, entre 1 y 45 caracteres.
- `placeholder`: ayuda dentro del campo, hasta 100 caracteres.
- `style`: `SHORT` o `PARAGRAPH`.
- `required`: `true` por defecto; `false` permite dejar la respuesta vacía.
- `minLength`: mínimo opcional entre 0 y 1024.
- `maxLength`: máximo entre 1 y 1024 (por defecto 500).

El bot valida la definición al iniciar y vuelve a comprobar las preguntas obligatorias al recibir el formulario. Las respuestas vacías opcionales no se muestran como campos en el embed del ticket.

## Textos de embeds

Los campos opcionales dentro de `embedText` reemplazan el texto traducido por defecto. Déjalos vacíos para conservar la traducción del idioma elegido.

| Campo | Variables disponibles |
|---|---|
| `panelTitle`, `panelDescription`, `panelFooter` | Ninguna |
| `ticketOpenedTitle` | `{count}`, `{type}` |
| `ticketOpenedDescription` | `{user}`, `{type}`, `{priority}` |
| `ticketOpenedFooter` | `{count}`, `{type}` |
| `ticketClosedDescription` | `{closer}`, `{reason}` |
| `ticketReopenedDescription` | `{reopener}` |
| `ticketClosedDMTitle` | `{count}`, `{type}` |
| `ticketClosedDMDescription` | `{count}`, `{type}`, `{closer}`, `{reason}` |
| `ratingRequestDescription` | `{count}` |
| `ticketLogTitle` | `{count}` |
| `userStatsTitle` | `{user}` |

También hay campos de texto para los títulos de cierre, reapertura, valoración, registro, estadísticas y aviso de actualización.

## Colores de embeds

Los colores se configuran en `embedColors`. Aceptan formato hexadecimal `#RRGGBB` o `#RGB`. Un valor vacío utiliza el color predeterminado de esa función. Los tipos de ticket conservan su propio campo `color`, que prevalece sobre el color principal cuando no se establece un color global específico para el embed de apertura.

## Horario laboral y SLA

La configuración inicial usa **America/Santiago**, de lunes a viernes, entre **09:00 y 18:00**. Puedes cambiar la zona horaria y el horario desde Configuración → Horario laboral. Para cambiar los días de atención, edita el arreglo `businessHours.days` en el editor JSON (domingo = 0, lunes = 1, … sábado = 6).

Cuando `businessHours.enabled` está activo, los recordatorios al equipo, el cierre por inactividad y el SLA cuentan únicamente minutos dentro del horario definido. Fuera de ese horario, el contador queda pausado. Al desactivarlo, se cuentan horas corridas.

### SLA de primera respuesta

`responseSla.enabled` activa el objetivo de primera respuesta del equipo. `targetHours` define cuántas horas laborales tiene el equipo para enviar su primera respuesta. El bot guarda la hora de esa primera respuesta y, si se supera el objetivo, registra el vencimiento y avisa en el canal del ticket. Las migraciones agregan estos campos a la base de datos existente sin borrar tickets ni crear una base paralela. El comando `/stats` también muestra el total de tickets que incumplieron el SLA.

El SLA mide la primera respuesta del equipo, no el tiempo total hasta cerrar el ticket. Las respuestas posteriores no reinician el contador.

## Aviso de licencia

La licencia AGPL-3.0-only de MSK Ticket Bot exige conservar una atribución visible en el panel de tickets. Por eso, aunque personalices el título, la descripción o el pie, el panel seguirá mostrando **MSK Ticket Bot by MSK Scripts** y un enlace al proyecto original. No elimines ese aviso.

## Identidad visual

- El nombre del dashboard se muestra como **Cafetería Humilde**.
- El acento y favicon del dashboard se gestionan en Ajustes del dashboard.
- El logotipo y banner del panel de Discord se cargan desde Configuración → Panel de tickets.
- Los colores y textos de los embeds se gestionan en Configuración.

## Idioma

Los archivos de traducción del bot y la interfaz general del dashboard incluyen español. El editor estructurado de configuración también traduce secciones, etiquetas, opciones y ayudas al seleccionar español. Los textos personalizados que escriba el administrador se muestran exactamente como se guardan.
