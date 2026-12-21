# Configuración de Café Soporte

Esta instalación funciona únicamente como bot de Discord. No necesita dashboard web ni editar archivos JSONC.

## Inicio en X Systems

- Runtime: **Node.js 24**.
- Comando de inicio: `npm start` (ejecuta `node index.js`).
- Base de datos: SQLite local en `data/tickets.db`.
- No configures puertos web, OAuth, `CLIENT_SECRET` ni `SESSION_SECRET`.

## Variables de entorno

Configura las variables de `.env.example` desde la sección **Environment** del hosting. Las tres obligatorias para conectar el bot son:

- `TOKEN`: token privado del bot. Nunca lo publiques ni lo compartas.
- `CLIENT_ID`: Application ID de Discord.
- `GUILD_ID`: ID del servidor donde se registran los comandos.

Para habilitar tickets también debes configurar `OPEN_TICKET_CHANNEL_ID`, una categoría para cada tipo habilitado y al menos un rol de soporte por tipo (o mediante `STAFF_ROLE_IDS`). Los IDs se copian desde Discord con Developer Mode activado. Los roles múltiples se separan con comas.

Las variables específicas de cada tipo usan su valor `codeName`. Por ejemplo, para `support` se usan `TICKET_TYPE_SUPPORT_CATEGORY_ID` y `TICKET_TYPE_SUPPORT_STAFF_ROLE_IDS`.

Una variable de lista vacía conserva el valor predeterminado. Para vaciar una lista de forma explícita escribe `[]`.

## Ajustes adicionales con CONFIG_JSON

Los ajustes de comportamiento y presentación tienen valores predeterminados dentro del repositorio. Para personalizarlos sin editar archivos, usa `CONFIG_JSON` con un objeto JSON válido. Por ejemplo:

```json
{
  "lang": "es",
  "mainColor": "#D98BB8",
  "closeOption": {
    "dmUser": true,
    "createTranscript": true
  }
}
```

Los objetos se combinan con los valores predeterminados; los arreglos se reemplazan completos. Las variables de entorno dedicadas para IDs se aplican después y tienen prioridad sobre `CONFIG_JSON`.

## Banners e imágenes

Sube los archivos a `assets/` del bot. Luego habilita los banners correspondientes mediante `CONFIG_JSON`, por ejemplo `ticketBanners.open.enabled` y `ticketBanners.open.file`.

## Validación

Si faltan IDs necesarios o alguno no tiene formato de ID de Discord, el bot lo indicará en los registros y mantendrá bloqueada la apertura de tickets. Corrige las variables y reinicia el bot.

No compartas el valor de `TOKEN` ni claves privadas para recibir ayuda.
