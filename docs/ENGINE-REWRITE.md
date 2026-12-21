# Motor independiente de tickets — Café Soporte

## Objetivo

Sustituir gradualmente el motor heredado por una implementación propia de Café Soporte. La nueva implementación conservará el comportamiento funcional acordado, sin reutilizar código fuente de MSK ni depender de sus servicios, API, panel de alojamiento o sistema de actualizaciones.

Esta rama parte del HEAD actual de la PR #8 como respaldo. La PR #8 no se modifica, no se fusiona y no se despliega durante esta migración.

## Reglas

1. No borrar módulos heredados hasta que sus reemplazos estén integrados y probados.
2. No copiar ni adaptar literalmente implementaciones heredadas para los módulos nuevos. Usar requisitos funcionales, contratos públicos de Discord.js y diseño propio.
3. No eliminar ni alterar avisos de licencia mientras el repositorio siga conteniendo partes derivadas. La sustitución técnica no constituye por sí sola una conclusión legal.
4. Mantener compatibilidad de lectura con la base SQLite existente; las migraciones serán aditivas, transaccionales y respaldables.
5. Mantener Node.js 24, discord.js v14, SQLite y configuración por variables de entorno para X Systems.
6. No modificar secretos ni credenciales.
7. No fusionar ni desplegar sin autorización expresa.

## Contrato funcional

- Tipos: support (Ayuda general), report (Reportar un problema) y request (Solicitud o consulta).
- Una sola categoría de Discord para todos los tickets.
- Panel y formularios configurables, con preguntas opcionales por tipo.
- Resumen persistente con creador, estado, tipo, responsable, respuestas y controles.
- Acciones: reclamar/liberar, transferir, cambiar tipo, prioridad, bloquear/desbloquear, nota interna, participantes, cerrar, reabrir y eliminar con confirmación.
- STAFF accede según tipo; supervisores y administradores explícitos mantienen acceso global. Tras reclamar, el responsable y el creador conversan; el resto del STAFF pierde acceso según la política acordada.
- OWNERBOT tiene control total. ADMIN se define explícitamente; Administrator de Discord no concede privilegios del bot. /setup y /blacklist quedan restringidos a OWNERBOT/ADMIN.
- Valoración por DM al cerrar, con alternativa en canal.
- Transcripción HTML local como ruta principal/fallback, sin proveedor externo obligatorio.
- Banners independientes para panel, ticket abierto y ticket cerrado.
- Serialización por canal, ACK temprano de interacciones y consultas/cache eficientes.
- No borrar automáticamente el canal al cerrar: debe poder reabrirse y conservar el flujo de valoración.

## Inventario técnico inicial

### Acoplamientos externos que deben desaparecer del runtime

- src/utils/mskApi.js: API key, nivel de servicio y subida/consulta de transcripciones a MSK.
- src/client.js: consulta de API key, niveles y límites; banner e información de producto MSK.
- src/utils/versionCheck.js: consulta de releases del repositorio MSK.
- src/utils/updater.js y scripts/update.js: rutina de actualización heredada; sustituir por procedimiento neutro o retirar si X Systems no lo necesita.
- Integraciones de dashboard/supervisor que asuman niveles, API o endpoints MSK.
- discord_ticketbot-2.24.0.zip: copia empaquetada del upstream; retirar del producto final propio.

### Núcleo que requiere diseño e implementación nuevos

- Dominio de tickets y máquina de estados.
- Repositorio/persistencia SQLite y migraciones.
- Servicio de autorización y política de acceso por tipo, estado y responsable.
- Orquestación de apertura, reclamación, transferencia, cierre, reapertura y eliminación.
- Adaptadores Discord para canales, permisos, interacciones, mensajes y eventos.
- Transcripciones HTML locales y adjuntos con límites.
- Registro de valoraciones y métricas.

### Superficie que requiere verificación de independencia

- Configuración de despliegue, variables de entorno, traducciones, textos, identidad visual y assets propios.
- Banners, documentación escrita específicamente para Café Soporte y pruebas que describan requisitos.
- Comandos, componentes y embeds: revisar cada archivo y sus imports; que un archivo sea nuevo o modificado no demuestra independencia si delega en módulos heredados.

## Fases y criterios de salida

### Fase 0 — Aislamiento y mapa de dependencias
- [x] Crear rama de migración separada desde el HEAD actual de la PR #8.
- [ ] Trazar imports y llamadas desde comandos/componentes hasta el motor y servicios externos.
- [ ] Clasificar archivos: propio verificable, derivado, mixto o pendiente de revisión.
- [ ] Identificar tablas, índices, claves y migraciones existentes.

### Fase 1 — Contratos y persistencia
- [ ] Definir entidades, estados y reglas de transición.
- [ ] Definir repositorio SQLite independiente.
- [ ] Crear pruebas de migración y compatibilidad con datos existentes.

### Fase 2 — Motor de dominio
- [ ] Implementar servicios propios y pruebas unitarias sin Discord.
- [ ] Cubrir autorización, concurrencia, idempotencia y errores parciales.

### Fase 3 — Adaptador Discord
- [ ] Conectar comandos, botones, menús y modales al nuevo servicio.
- [ ] Verificar permisos de canal y ACK temprano.
- [ ] Implementar transcripciones y valoración sin API externa.

### Fase 4 — Retirada de dependencias heredadas
- [ ] Eliminar llamadas y configuración MSK del runtime.
- [ ] Retirar zip upstream, updater heredado, branding y documentación que ya no correspondan.
- [ ] Revisar licencias, avisos, procedencia de assets y archivos remanentes antes de afirmar independencia.

### Fase 5 — Validación
- [ ] CI verde en Node.js 24.
- [ ] Pruebas automatizadas de regresión y migración.
- [ ] Prueba real en servidor de pruebas: roles, permisos, concurrencia, DMs, adjuntos, reinicios y SQLite.
- [ ] Revisión final de dependencias y avisos legales.

## Estado

La rama de migración está creada. El inventario inicial detecta dependencias explícitas de MSK en el arranque, API, transcripciones, comprobación de versiones y actualización. Todavía no se ha reemplazado el motor ni se declara independencia legal o técnica. La siguiente tarea es completar el mapa de dependencias y el esquema de datos antes de introducir cambios de comportamiento.