# Café Soporte

Bot de atención mediante tickets privados para Discord, basado en Discord.js v14 y SQLite.

## Estado del proyecto

- Ejecución prevista en **X Systems** con **Node.js 24**.
- Inicio mediante `npm start`.
- Base de datos local SQLite.
- Una sola categoría compartida para todos los tickets.
- Configuración mediante variables de entorno; no requiere dashboard web.
- La PR de desarrollo permanece separada de `main` hasta completar las pruebas.

## Funcionalidades

- Panel de apertura y formularios por tipo de ticket.
- Resumen persistente con creador, encargado, estado, tipo y respuestas.
- Reclamar, liberar, transferir, cambiar tipo y prioridad.
- Bloquear/desbloquear conversaciones.
- Notas internas y gestión de participantes.
- Cierre, reapertura y transcripciones HTML.
- Valoraciones por mensaje directo y publicación en un canal.
- Banners independientes para panel, ticket abierto y ticket cerrado.
- Interfaz sin emojis: decoración tipográfica, iconos sencillos y separadores.
- Dirección visual de cafetería anime con ilustraciones de gatitas anime, aptas para todo público.
- Registros configurables de actividad de tickets.\n- Estadísticas individuales y semanales del staff.\n- Panel de postulaciones con botón externo a Google Forms.

## Instalación en X Systems

1. Selecciona **Node.js 24** como runtime.
2. Instala las dependencias con `npm install` si el panel no lo hace automáticamente.
3. Copia las variables de `.env.example` a la sección **Environment**.
4. Configura `TOKEN`, `CLIENT_ID`, `GUILD_ID`, `TICKETS_CATEGORY_ID` y `OPEN_TICKET_CHANNEL_ID`.
5. Configura también `STAFF_ROLE_IDS` (o los roles por tipo), `LOGS_CHANNEL_ID` y `RATINGS_CHANNEL_ID`: registros y valoraciones están activados por defecto. Si todavía no tienes esos canales, puedes establecer `LOGS_ENABLED=false` y/o `RATING_ENABLED=false`.
6. Revisa los tipos de ticket en `config/config.example.jsonc` y comprueba que los IDs configurados pertenezcan a tu servidor.
7. Inicia el proceso con `npm start`.

**Importante:** si falta un canal o rol requerido por una función activada, el bot mantiene bloqueadas las interacciones de tickets hasta que corrijas la configuración y reinicies. No publiques el token del bot ni claves privadas. Los IDs de Discord no son secretos.

## Configuración

La referencia principal es [`.env.example`](.env.example). La guía en español está en [`docs/CUSTOMIZACION-ES.md`](docs/CUSTOMIZACION-ES.md).

- `TICKETS_CATEGORY_ID`: categoría única donde permanecen todos los tickets, incluso al cambiar su tipo, cerrarlos o reabrirlos.
- `STAFF_ROLE_IDS` y las variables `TICKET_TYPE_<TIPO>_...`: acceso del equipo según el tipo.\n- `DEVELOPER_ROLE_ID`: rol Desarrollador con acceso administrativo global y acceso a `/stats`; no concede `/creditos`.\n- `SUPERVISOR_ROLE_IDS`: supervisores con acceso a `/postulacion abrir` y `/postulacion cerrar`.\n- `ADMIN_USER_IDS`: administradores adicionales.\n- `BOT_OWNER_ID`: identidad OWNERBOT, única autorizada para `/creditos`.\n- `STAFF_APPLICATION_CHANNEL_ID`: canal público del panel de postulaciones.\n- `STAFF_APPLICATION_FORM_URL`: enlace HTTPS de Google Forms que abre el botón de inscripción.\n- `STAFF_APPLICATION_REVIEW_CHANNEL_ID` y `STAFF_APPLICATION_NOTIFY_ROLE_IDS`: quedan disponibles para futuras integraciones de revisión; el botón público no recopila respuestas dentro de Discord.
- `LOGS_ENABLED` y `LOGS_CHANNEL_ID`: registros.
- `RATING_ENABLED` y `RATINGS_CHANNEL_ID`: valoraciones.
- `CAFE_PANEL_BANNER_URL`, `CAFE_TICKET_OPEN_BANNER_URL` y `CAFE_TICKET_CLOSED_BANNER_URL`: imágenes opcionales mediante enlaces HTTPS directos.
- `CONFIG_JSON`: personalización avanzada opcional.

SQLite se guarda localmente. Antes de usar el bot en producción, confirma que el almacenamiento de X Systems persista entre reinicios y reinstalaciones; no asumas que el disco del contenedor es permanente.

## Permisos del equipo\n\n- **OWNERBOT** (`BOT_OWNER_ID`): acceso de propietario y uso exclusivo de `/creditos`.\n- **Desarrollador** (`DEVELOPER_ROLE_ID`): acceso administrativo global a comandos, acciones y tickets, además de `/stats`; no puede usar `/creditos`.\n- **Administradores** (`ADMIN_USER_IDS`): acceso administrativo.\n- **Supervisores** (`SUPERVISOR_ROLE_IDS`): supervisión de tickets y gestión del panel mediante `/postulacion abrir` y `/postulacion cerrar`.\n- **Staff** (`STAFF_ROLE_IDS` y roles por tipo): acciones y estadísticas de staff según sus permisos.\n\nEl comando `/postulacion` edita el panel existente al abrir o cerrar la convocatoria. El botón de inscripción es un enlace directo a Google Forms; no se almacenan respuestas del formulario en la base de datos del bot.\n\n## Pruebas

Ejecuta `npm run check:menus` para comprobar los handlers de menús y ejecutar toda la suite automatizada con límite de tiempo. También puedes ejecutar `npm test`. Las pruebas automatizadas no sustituyen las pruebas reales de permisos, roles, canales, mensajes directos y persistencia en un servidor de Discord.

## Licencia y atribución

Consulta [`LICENSE.md`](LICENSE.md) y [`NOTICE`](NOTICE). El NOTICE contiene condiciones adicionales de atribución para el software derivado; no elimines ni ocultes los avisos exigidos. La atribución correspondiente también se conserva en la interfaz de Discord mientras esas condiciones sean aplicables.
