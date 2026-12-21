# Configuración de Café Soporte

Esta instalación funciona únicamente como bot de Discord. No necesita dashboard web ni editar archivos JSONC.

## Inicio en X Systems

- Runtime: **Node.js 24**.
- Comando: `npm start`.
- Base de datos: SQLite local en `data/tickets.db`.

## Una sola categoría para todos los tickets

Configura `TICKETS_CATEGORY_ID` con el ID de la categoría donde deben permanecer todos los tickets. Los tickets de todos los tipos se crean ahí y permanecen ahí al reclamarse, cerrarse o reabrirse. Cambiar el tipo de un ticket tampoco lo mueve a otra categoría.

El tipo elegido se distingue en el nombre del canal. La plantilla predeterminada es `ticket-TICKETTYPE-USERNAME`. Puedes usar estos marcadores en `ticketNameOption` mediante `CONFIG_JSON`:

- `TICKETTYPE`: código del tipo elegido (por ejemplo, support o custom).
- `USERNAME`: nombre de Discord del creador.
- `USERID`: ID del creador.
- `TICKETCOUNT`: número correlativo del ticket.

## Variables obligatorias

- `TOKEN`: token privado del bot. Nunca lo publiques.
- `CLIENT_ID`: Application ID.
- `GUILD_ID`: ID del servidor.
- `OPEN_TICKET_CHANNEL_ID`: canal donde se publica el panel.
- `TICKETS_CATEGORY_ID`: categoría única de todos los tickets.
- `STAFF_ROLE_IDS` o roles específicos por tipo: al menos un rol de soporte para cada tipo habilitado.

Los IDs se copian desde Discord con Developer Mode activado. Los roles múltiples se separan con comas.

## Presencia del bot por ENV

Puedes configurar la presencia sin editar archivos:

- `BOT_PRESENCE_ENABLED`: activa o desactiva la presencia.
- `BOT_PRESENCE_STATUS`: online, idle, dnd o invisible.
- `BOT_PRESENCE_TYPE`: PLAYING, WATCHING, LISTENING, STREAMING o COMPETING.
- `BOT_PRESENCE_DYNAMIC`: false para texto fijo, true para estadísticas.
- `BOT_PRESENCE_TEXT`: actividad fija.
- `BOT_PRESENCE_DYNAMIC_TEXT`: actividad dinámica; admite `{open}`, `{total}` y `{closed}`.
- `BOT_PRESENCE_INTERVAL_MINUTES`: intervalo dinámico, de 1 a 1440 minutos.
- `BOT_PRESENCE_URL`: URL si el tipo es STREAMING.

Reinicia el bot después de modificar variables de entorno.

## Personalización avanzada

`CONFIG_JSON` permite cambiar ajustes adicionales con un objeto JSON válido. Los objetos se combinan con los valores predeterminados y las listas reemplazan las listas completas. Las variables ENV dedicadas tienen prioridad.

No compartas el valor de `TOKEN` ni claves privadas para recibir ayuda.
