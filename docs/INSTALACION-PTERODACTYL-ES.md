# Instalación en Pterodactyl (Infynix)

Esta guía está pensada para una instalación existente de Pterodactyl con Node.js 26. No requiere Docker, una base de datos externa, una API de MSK ni un dashboard público.

## 1. Preparar la aplicación de Discord

1. Entra en https://discord.com/developers/applications y crea una aplicación.
2. En **Bot**, crea el bot y copia su token. No lo compartas ni lo publiques.
3. Copia el **Application ID** desde General Information.
4. En **Bot → Privileged Gateway Intents**, activa **Server Members Intent** y **Message Content Intent**. El código solicita ambos intents; deben estar habilitados para que la conexión funcione correctamente.
5. Invita el bot al servidor con el enlace OAuth2 que aparece en los logs si faltan permisos. El bot necesita:
   - View Channels
   - Send Messages
   - Embed Links
   - Attach Files
   - Read Message History
   - Manage Channels
   - Manage Roles
   - Manage Messages
   - scopes: bot y applications.commands

El rol del bot debe estar por encima de los roles del equipo de soporte que vaya a administrar.

## 2. Subir el proyecto

1. Descarga el ZIP de la rama `main` de este repositorio.
2. Descomprímelo y sube el contenido al servidor Pterodactyl.
3. Comprueba que `package.json`, `package-lock.json`, `index.js`, `dashboard.js`, `config/` y `src/` estén en la raíz del servidor, no dentro de una carpeta adicional.
4. Usa Node.js 26. El proyecto requiere Node.js 24 o superior.

El comando de inicio `npm start` ya usa `dashboard.js`. Como el dashboard está desactivado por defecto, el proceso inicia el bot supervisado y no abre ningún puerto web. No cambies el startup command del egg.

## 3. Variables de entorno

En **Startup / Variables** del servidor, o en el archivo `.env` si el panel permite editarlo, configura:

```env
TOKEN=TOKEN_DEL_BOT
CLIENT_ID=ID_DE_LA_APLICACION
GUILD_ID=ID_DE_TU_SERVIDOR
DASHBOARD_ENABLED=false

# IDs de Discord: valores privados del servidor, no del archivo JSONC
OPEN_TICKET_CHANNEL_ID=ID_CANAL_PANEL
STAFF_ROLE_IDS=ID_ROL_STAFF_1,ID_ROL_STAFF_2
TICKET_TYPE_SUPPORT_CATEGORY_ID=ID_CATEGORIA_SOPORTE
TICKET_TYPE_CUSTOM_CATEGORY_ID=ID_CATEGORIA_OTRAS
```

No pegues el token, secretos OAuth ni IDs privados en Discord, GitHub, capturas públicas ni conversaciones. Si el token se filtra, regénéralo en Discord Developer Portal.

No necesitas `MSK_API_KEY`: las transcripciones HTML locales funcionan sin ese servicio. Tampoco necesitas configurar `DATABASE_URL`; SQLite local es el valor predeterminado.

## 4. Configuración de tickets

Los textos, colores, preguntas y comportamiento se mantienen en `config/config.jsonc`. Los IDs de Discord se configuran en variables privadas de entorno (archivo `.env` o **Startup → Variables** del panel). Las variables de entorno tienen prioridad sobre los valores del JSONC.

Variables disponibles:

| Variable | Contenido |
|---|---|
| `OPEN_TICKET_CHANNEL_ID` | Canal del panel |
| `LOGS_CHANNEL_ID` | Canal de registros |
| `RATINGS_CHANNEL_ID` | Canal de valoraciones |
| `CLAIMED_CATEGORY_ID` | Categoría al reclamar |
| `CLOSED_CATEGORY_ID` | Categoría al cerrar |
| `STAFF_ROLE_IDS` | Roles globales de soporte, separados por comas |
| `BLOCKED_CREATOR_ROLE_IDS` | Roles que no pueden crear tickets |
| `OPEN_TICKET_PING_ROLE_IDS` | Roles que se mencionan al abrir |
| `RATING_COMMENT_ROLE_IDS` | Roles que pueden comentar valoraciones |
| `TICKET_TYPE_SUPPORT_CATEGORY_ID` | Categoría del tipo `support` |
| `TICKET_TYPE_SUPPORT_STAFF_ROLE_IDS` | Staff del tipo `support` |
| `TICKET_TYPE_SUPPORT_BLOCKED_ROLE_IDS` | Roles bloqueados para `support` |
| `TICKET_TYPE_SUPPORT_REQUIRED_ROLE_IDS` | Roles requeridos para `support` |
| `TICKET_TYPE_CUSTOM_CATEGORY_ID` | Categoría del tipo `custom` |
| `TICKET_TYPE_CUSTOM_STAFF_ROLE_IDS` | Staff del tipo `custom` |
| `TICKET_TYPE_CUSTOM_BLOCKED_ROLE_IDS` | Roles bloqueados para `custom` |
| `TICKET_TYPE_CUSTOM_REQUIRED_ROLE_IDS` | Roles requeridos para `custom` |

Para tipos adicionales, usa el mismo patrón con su `codeName` en mayúsculas: por ejemplo, `TICKET_TYPE_BILLING_CATEGORY_ID`. Para listas, separa los IDs con comas, sin corchetes.

Los IDs de usuarios individuales no se necesitan para la configuración normal: el propietario se detecta desde Discord y los permisos individuales del dashboard se administran desde su sistema de permisos. No inventes variables para personas que no estén configuradas por el proyecto.

Para copiar IDs, activa el **Modo desarrollador** en Discord → Ajustes → Avanzado y usa **Copiar ID**.

## 5. Primer arranque

1. Guarda los cambios.
2. Inicia el servidor desde Pterodactyl.
3. Revisa la consola. Si aparece una lista de campos pendientes, corrige esos IDs en `config/config.jsonc` y reinicia.
4. Comprueba que el bot aparece conectado en Discord y que el log confirma los permisos requeridos.
5. Ejecuta `/setup` en Discord con una cuenta administradora. El bot publicará el panel en el canal indicado por `openTicketChannelId`.
6. Abre un ticket de prueba y verifica que el usuario y el equipo de soporte tengan los permisos correctos.

## 6. Dashboard web

El dashboard está desactivado por defecto. El bot de tickets funciona sin él y se administra mediante Discord y `config/config.jsonc`.

No pongas `DASHBOARD_ENABLED=true` ni expongas el puerto hasta tener una ruta HTTPS real, una URL estable y OAuth2 configurado. No uses HTTP público ni desactives la protección HTTPS.

## 7. Diagnóstico rápido

- **Missing Permissions (50013):** vuelve a invitar el bot con los permisos requeridos y sube su rol por encima de los roles del equipo.
- **Invalid token:** regenera/corrige `TOKEN` en las variables privadas del servidor.
- **Bot online, pero no crea tickets:** revisa los IDs de canal/categoría y los permisos de la categoría.
- **Slash commands no aparecen:** confirma que la invitación incluyó el scope `applications.commands`, espera la sincronización de Discord y vuelve a revisar los comandos del servidor.
- **SQLite no escribe:** confirma que el directorio `data/` existe y que el usuario del proceso puede escribir en él.

No publiques logs completos si contienen tokens, secretos o datos privados.
