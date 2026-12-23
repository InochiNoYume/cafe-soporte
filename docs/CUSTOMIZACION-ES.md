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

## Identidad visual Café Soporte

La paleta oficial usa crema, miel, ámbar, cobre, café, verdes oliva/bosque y tonos oscuros. Los valores hexadecimales completos son:

- Claros y acentos: `#FFF7E6`, `#F7D08A`, `#F2B857`, `#E89B42`, `#E09A48`, `#B86B2B`.
- Cafés y verdes: `#6E473B`, `#5C3824`, `#586E38`, `#3B4D2B`, `#3B2216`.
- Oscuros: `#35343B`, `#2C2645`, `#232227`, `#1A2238`, `#121115`.

Los embeds usan esta distribución predeterminada: cobre para panel y apertura, café para cierre, verde oliva para reapertura, ámbar para registros, miel para valoraciones, verde bosque para estadísticas y ciruela para estadísticas individuales. Los banners son imágenes independientes; no se generan automáticamente a partir de estos colores.

Puedes personalizar cada color desde X Systems → Environment, sin editar archivos:

- `CAFE_COLOR_MAIN`, `CAFE_COLOR_PANEL`, `CAFE_COLOR_TICKET_OPENED`.
- `CAFE_COLOR_TICKET_CLOSED`, `CAFE_COLOR_TICKET_REOPENED`, `CAFE_COLOR_TICKET_CLOSED_DM`.
- `CAFE_COLOR_TICKET_LOG`, `CAFE_COLOR_RATING_REQUEST`, `CAFE_COLOR_STATS`, `CAFE_COLOR_USER_STATS`, `CAFE_COLOR_UPDATE_AVAILABLE`.

Déjalas vacías para conservar la paleta oficial. Los valores personalizados deben ser hexadecimales, por ejemplo `#B86B2B`. Reinicia el bot después de cambiarlos.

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


## Banners mediante enlaces HTTPS

Los banners ya no requieren subir archivos a `assets/`. En X Systems → Environment puedes configurar:

- `CAFE_PANEL_BANNER_URL`: imagen del panel de apertura.
- `CAFE_TICKET_OPEN_BANNER_URL`: imagen publicada al abrir el ticket.
- `CAFE_TICKET_CLOSED_BANNER_URL`: imagen publicada al cerrar el ticket.

Usa enlaces HTTPS públicos y directos a imágenes PNG, JPG, JPEG, GIF o WEBP. No sirven enlaces a páginas de visualización ni archivos que exijan iniciar sesión. Una variable vacía deja ese banner sin personalizar. Los archivos locales en `assets/` siguen disponibles como alternativa heredada.


## Acceso de propietario y administradores

Configura estas variables en el panel de entorno de X Systems o en tu archivo .env local y reinicia el bot:

- BOT_OWNER_ID: ID de tu cuenta. El propietario puede probar todas las funciones del bot, incluidas las que normalmente requieren acceso de staff o administrador.
- ADMIN_USER_IDS: IDs de las cuentas autorizadas para los comandos [ADMIN], separados por comas.

Ejemplo:

    BOT_OWNER_ID="111111111111111111"
    ADMIN_USER_IDS="222222222222222222,333333333333333333"

El comando /setup requiere acceso ADMIN o OWNERBOT. El comando /creditos es exclusivo de OWNERBOT; ADMIN no puede utilizarlo. Tener el permiso Administrator de Discord, por sí solo, no autoriza esos comandos. El propietario configurado sí puede ejecutar los comandos [STAFF] para realizar pruebas sin asignarse roles de staff.


## Acceso de supervisores

Configura SUPERVISOR_ROLE_IDS con los IDs de los roles de Discord que tendrán supervisión global. Si hay varios, sepáralos por comas:

    SUPERVISOR_ROLE_IDS="ID_ROL_SUPERVISOR_1,ID_ROL_SUPERVISOR_2"

Los supervisores pueden:
- Ver todos los tickets, independientemente del tipo.
- Mantener acceso a los tickets reclamados por otro miembro del staff.
- Intervenir y escribir en los tickets cuando sea necesario.
- Ejecutar los comandos [STAFF].

Los supervisores no reciben automáticamente los comandos [ADMIN]. Para esos comandos se mantiene la lista ADMIN_USER_IDS y el BOT_OWNER_ID. El propietario configurado conserva el acceso de pruebas.
