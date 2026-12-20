# Instalación en Pterodactyl (Infynix)

Esta guía está pensada para una instalación existente de Pterodactyl con Node.js 26. No requiere Docker, una base de datos externa, una API de MSK ni un dashboard público.

## 1. Preparar la aplicación de Discord

1. Entra en https://discord.com/developers/applications y crea una aplicación.
2. En **Bot**, crea el bot y copia su token. No lo compartas ni lo publiques.
3. Copia el **Application ID** desde General Information.
4. En **Bot → Privileged Gateway Intents**, activa **Server Members Intent** y **Message Content Intent**. El código solicita ambos intents; si no los habilitas, la conexión puede fallar.
4. Activa **Server Members Intent** solo si el panel de Developer Portal lo exige para las funciones que utilices; no actives intents privilegiados por costumbre.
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
```

No pegues el token en Discord, GitHub, capturas públicas ni conversaciones. Si ya se filtró, regenera el token en Discord Developer Portal.

No necesitas `MSK_API_KEY`: las transcripciones HTML locales funcionan sin ese servicio. Tampoco necesitas configurar `DATABASE_URL`; SQLite local es el valor predeterminado.

## 4. Configuración de tickets

En el primer arranque se genera `config/config.jsonc` desde `config/config.example.jsonc`. Edita el archivo generado y reemplaza los marcadores:

- `openTicketChannelId`: ID del canal donde publicarás el panel.
- Cada `ticketTypes[].categoryId`: ID de la categoría donde se crearán los tickets.
- `rolesWhoHaveAccessToTheTickets`: IDs de los roles de soporte.
- `roleToPingWhenOpenedId`: solo si activas `pingRoleWhenOpened`.
- `logsChannelId`: solo si activas `logs`.
- `ratingSystem.ratingsChannelId`: solo si activas el sistema de valoraciones.

Para copiar IDs, activa el **Modo desarrollador** en Discord → Ajustes → Avanzado y usa **Copiar ID**.

La configuración inicial del repositorio usa español, color rosa suave y menú desplegable. Los registros y valoraciones pueden activarse después de crear sus canales. No dejes los marcadores de ejemplo en campos que hayas activado.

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
