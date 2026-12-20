# Personalización de Cafetería Humilde Tickets

Esta adaptación conserva la base de MSK Ticket Bot y añade controles específicos para Cafetería Humilde. El idioma de los mensajes del bot y el idioma del dashboard son independientes.

## Tipos de tickets

Cada entrada de `ticketTypes` incluye `enabled`:

- `true`: aparece en el panel y se puede abrir.
- `false`: deja de aparecer en las opciones de apertura, pero conserva preguntas, roles, categoría, color y mensajes.
- Si el campo no existe en una configuración anterior, el tipo sigue activo por compatibilidad.

No elimines un tipo solo para pausarlo. Desactívalo desde el editor de configuración.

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

## Aviso de licencia

La licencia AGPL-3.0-only de MSK Ticket Bot exige conservar una atribución visible en el panel de tickets. Por eso, aunque personalices el título, la descripción o el pie, el panel seguirá mostrando **MSK Ticket Bot by MSK Scripts** y un enlace al proyecto original. No elimines ese aviso.

## Identidad visual

- El nombre del dashboard se muestra como **Cafetería Humilde**.
- El acento y favicon del dashboard se gestionan en Ajustes del dashboard.
- El logotipo y banner del panel de Discord se cargan desde Configuración → Panel de tickets.
- Los colores y textos de los embeds se gestionan en Configuración.

## Idioma

Los archivos de traducción del bot y la interfaz general del dashboard incluyen español. El editor estructurado de configuración también traduce secciones, etiquetas, opciones y ayudas al seleccionar español. Los textos personalizados que escriba el administrador se muestran exactamente como se guardan.
