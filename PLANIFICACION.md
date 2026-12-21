# Planificación de desarrollo — Café Soporte

> Documento de planificación del repositorio `InochiNoYume/cafe-soporte`.
> Esta hoja de ruta describe el trabajo pendiente; no certifica que las funciones estén implementadas.

## 1. Objetivo y alcance

Evolucionar la adaptación de MSK Ticket Bot para que Café Soporte ofrezca una atención profesional, en español, con separación estricta por tipo de ticket, permisos verificables en Discord, embeds completos y una experiencia visual coherente.

Todo el trabajo se realizará **sobre este repositorio**, conservando la base existente y evitando reescrituras innecesarias.

### Restricciones acordadas

- Hosting: X Systems Bot Hosting.
- Runtime: Node.js 24.
- Entrada del bot: `index.js`.
- Ejecución prevista: `npm run bot` o el comando directo equivalente del panel.
- Base de datos: SQLite local.
- Dashboard: desactivado; no se desarrollará ni desplegará en esta etapa.
- Sin Cloudflare, túneles, ngrok, VPS adicional ni servicios externos para alojar el bot.
- Los tokens y secretos se guardan únicamente en las variables privadas de X Systems; nunca en Git.
- No se cambiará de hosting sin una decisión explícita del propietario del proyecto.

**Nota del estado actual:** en el `package.json` revisado, `npm start` ejecuta `dashboard.js`, mientras que `npm run bot` ejecuta `index.js`. No usar `npm start` en la configuración de producción mientras ese script siga apuntando al dashboard.

## 2. Estado de partida del repositorio

La base actual es MSK Ticket Bot v2.24.0, Discord.js v14 y Node.js >=24. El repositorio ya incluye varias capacidades que deben auditarse y reutilizarse antes de programar:

- Tipos configurables mediante `ticketTypes`.
- Roles específicos por tipo mediante `staffRoles`.
- Preguntas y formularios por tipo.
- Personalización de textos y colores de embeds.
- Configuración de panel, logo y banner.
- Reclamación, cierre, reapertura y transcripciones.
- SQLite y migraciones de base de datos.

La primera tarea técnica será comprobar el comportamiento real de cada función en el código y en las pruebas. No se considerará implementada una característica únicamente porque exista una opción en el archivo de ejemplo.

## 3. Configuración e identificación por IDs

La configuración debe distinguir entre:

| Elemento | Identificador/configuración |
|---|---|
| Aplicación del bot | `CLIENT_ID` |
| Servidor | `GUILD_ID` |
| Token privado | `TOKEN` |
| Canal del panel | `openTicketChannelId` / variable existente equivalente |
| Canal de registros | `logsChannelId` |
| Categoría de cada tipo | `ticketTypes[].categoryId` |
| Equipo de cada tipo | `ticketTypes[].staffRoles` |
| Administradores de la aplicación | Lista de IDs de usuarios, si la base actual no cubre el requisito |
| Supervisores | Lista de IDs de usuarios o roles, según decisión confirmada |
| Roles de soporte/moderación/apelaciones | IDs asociados al tipo correspondiente |

Antes de añadir variables nuevas, se debe comprobar si la configuración actual ya permite almacenar el dato. Evitar mantener el mismo ID en dos lugares con comportamientos distintos.

### Datos que deben entregar los managers

- Tipos definitivos de tickets y sus nombres.
- Categoría de Discord de cada tipo.
- IDs de roles autorizados para cada tipo.
- IDs de administradores y supervisores.
- Canal del panel y canal de logs.
- Preguntas, textos de ayuda y respuestas requeridas de cada formulario.
- Horario de atención, si se activan SLA y recordatorios.
- Motivos y reglas de cierre, reapertura y bloqueo.
- Archivos de imagen definitivos para panel, apertura y cierre.

No se inventarán IDs ni se publicarán valores de ejemplo como si fueran IDs reales.

## 4. Modelo de permisos y privacidad

### 4.1 Acceso antes de reclamar

- El usuario que creó el ticket puede ver el canal y escribir.
- El equipo autorizado para ese tipo puede ver el ticket.
- El personal no asignado no puede enviar mensajes.
- Los tipos distintos mantienen sus equipos separados.

### 4.2 Acceso después de reclamar

- El responsable que reclama queda registrado como encargado.
- El creador y el responsable asignado pueden conversar.
- Los demás miembros ordinarios del staff pierden el acceso al canal reclamado.
- Supervisores y administradores se gestionan mediante excepciones explícitas; el alcance exacto de su visibilidad e intervención debe confirmarse con los managers.
- Al liberar o transferir el ticket, los permisos y el responsable se actualizan de forma atómica y se registra la acción.

### 4.3 Reglas de seguridad

- Los permisos deben aplicarse con overwrites reales del canal de Discord, no solo ocultando botones.
- Comprobar tanto `ViewChannel` como `SendMessages` y permisos relacionados.
- Validar que solo roles autorizados puedan reclamar, liberar, transferir, cerrar, reabrir o bloquear.
- Revalidar permisos en el servidor en cada interacción; no confiar en que un botón esté oculto.
- El rol del bot debe tener jerarquía y permisos suficientes para aplicar los overwrites.
- Tener en cuenta que el permiso global `Administrator` de Discord evita que los overwrites de canal restrinjan a ese miembro. No se puede prometer aislamiento frente a usuarios con ese permiso global.
- Si falla una actualización de permisos, detener la transición y mostrar un error claro; no anunciar que el ticket fue reclamado si los permisos no cambiaron.
- Registrar cambios de acceso, asignación y estado.

### 4.4 Decisión pendiente

Confirmar con los managers si supervisores y administradores:
1. pueden ver todos los tickets reclamados y no reclamados;
2. pueden escribir siempre o solo intervenir en casos autorizados.

La política ordinaria acordada es que, una vez reclamado, solo el creador y el responsable asignado conversan. Las excepciones de supervisión deben quedar documentadas.

## 5. Tipos de ticket y separación de equipos

Cada tipo debe poder definir:

- Código interno estable.
- Nombre, descripción y emoji.
- Activación/desactivación sin borrar su configuración.
- Categoría de Discord.
- Roles autorizados para atenderlo.
- Restricciones para abrirlo.
- Color y prioridad inicial.
- Mensaje de bienvenida.
- Preguntas específicas.

Ejemplos iniciales sujetos a confirmación: soporte general, moderación y apelaciones. No crear categorías definitivas hasta recibir la lista de los managers.

Un miembro de soporte general no debe acceder a apelaciones salvo que también tenga autorización explícita para ese tipo.

## 6. Panel y formularios

### Panel principal

- Usar el banner oficial de Café Soporte.
- Mostrar instrucciones breves y claras.
- Presentar solo los tipos habilitados.
- Usar selector o botones según la configuración existente.
- Actualizar el panel sin duplicarlo cuando se reinicie el bot, si la función actual lo permite.

### Formularios

- Preguntas independientes por tipo.
- Etiquetas y textos de ayuda claros.
- Respuestas cortas o párrafos según corresponda.
- Validación de campos obligatorios y límites.
- Conservar el orden de las preguntas.
- No mostrar campos vacíos como respuestas.

## 7. Embed principal del ticket

El ticket debe presentar un mensaje principal ordenado con:

1. Usuario que abrió el ticket.
2. Encargado asignado o **Sin asignar**.
3. Estado actual.
4. Tipo/categoría del ticket.
5. Mensaje de bienvenida.
6. Todas las preguntas y sus respectivas respuestas.
7. Controles interactivos disponibles según estado y permisos.
8. Banner correspondiente al estado al final.

Las respuestas deben mostrarse completas dentro de los límites de Discord. Si el contenido excede los límites de un embed o mensaje, dividirlo en partes ordenadas sin perder respuestas.

### Acciones previstas

- Reclamar y liberar.
- Transferir.
- Cerrar y reabrir.
- Bloquear y desbloquear, si la implementación actual lo soporta.
- Añadir y quitar participantes.
- Cambiar prioridad.
- Añadir notas internas.

Las notas internas nunca deben confundirse con mensajes visibles para el usuario. Cada acción tendrá autorización comprobada y registro de auditoría.

## 8. Banners e identidad visual

Se requieren tres imágenes distintas:

| Recurso | Uso |
|---|---|
| Banner oficial de Café Soporte | Panel principal de creación |
| Banner “Ticket Abierto” | Parte inferior del embed de apertura/atención abierta |
| Banner “Ticket Cerrado” | Parte inferior del embed de cierre |

Dirección visual: Kawaii Professional, con rosa pastel, lavanda, crema y cereza. Debe ser profesional, legible en móvil y consistente.

Los archivos definitivos y sus nombres/rutas se confirmarán antes de modificar los assets existentes. No reemplazar imágenes actuales sin identificar primero cuáles son las aprobadas.

## 9. Menciones y notificaciones

Al crear un ticket:

- Mencionar al usuario creador.
- Mencionar el rol de staff correspondiente a ese tipo.
- Evitar mencionar a todos los equipos.
- Configurar explícitamente las menciones permitidas de Discord.

Notificaciones adicionales sujetas a configuración:

- Ticket reclamado y responsable asignado.
- Transferencia de responsable.
- Cierre y reapertura.
- Participantes añadidos o retirados.
- Recordatorios al equipo y avisos al usuario.

Evitar pings repetidos o innecesarios.

## 10. Transcripciones, logs y persistencia

- Conservar transcripciones HTML.
- Incluir usuario, tipo, responsable, preguntas y respuestas.
- Registrar apertura, reclamación, liberación, transferencia, cierre y reapertura.
- Registrar cambios de permisos y errores relevantes.
- Mantener los datos en SQLite.
- Revisar migraciones para que las actualizaciones no borren tickets ni datos existentes.
- Definir qué información se conserva y quién puede acceder a logs y transcripciones.

## 11. Etapas de implementación

### Fase 1 — Auditoría técnica
- Revisar estructura, eventos, comandos, componentes, configuración y base de datos.
- Mapear qué funciones ya existen y dónde están implementadas.
- Ejecutar la suite de pruebas inicial y registrar resultados.
- Identificar riesgos de compatibilidad y puntos que requieren migración.

### Fase 2 — Modelo de roles y permisos
- Formalizar IDs y reglas de acceso.
- Implementar separación por tipo.
- Implementar modo sin reclamar: creador escribe, staff autorizado observa.
- Implementar modo reclamado: creador y responsable conversan; aplicar excepciones confirmadas.
- Probar transferencias, liberaciones y fallos de actualización de permisos.

### Fase 3 — Panel y formularios
- Configurar tipos y estados habilitados.
- Personalizar preguntas y validaciones.
- Confirmar publicación y actualización del panel.

### Fase 4 — Embeds y banners
- Diseñar el embed principal completo.
- Mostrar responsable y estado.
- Renderizar todas las preguntas y respuestas.
- Añadir banner al final según estado.
- Revisar diseño en móvil y escritorio.

### Fase 5 — Acciones y notificaciones
- Verificar cada botón y menú.
- Aplicar autorización en cada interacción.
- Configurar menciones al usuario y al rol correcto.
- Añadir mensajes de transferencia, cierre y reapertura.

### Fase 6 — Registros y estabilidad
- Revisar transcripciones y logs.
- Validar persistencia SQLite.
- Validar migraciones y recuperación tras reinicio.
- Mejorar mensajes de error y diagnóstico.

### Fase 7 — Pruebas y despliegue
- Ejecutar pruebas automatizadas y pruebas de integración en un servidor de prueba.
- Verificar permisos con usuarios de cada equipo.
- Comprobar arranque con Node.js 24 y `index.js`.
- Confirmar que dashboard y servicios externos no se inician.
- Documentar variables y configuración para X Systems.
- Desplegar solo después de superar los criterios de aceptación.

## 12. Matriz mínima de pruebas

| Escenario | Resultado esperado |
|---|---|
| Usuario abre soporte | Ticket en categoría correcta y ping al usuario + rol correcto |
| Usuario abre apelación | Solo equipo de apelaciones autorizado puede acceder |
| Staff de soporte intenta ver apelación | Acceso denegado si no tiene rol autorizado |
| Ticket sin reclamar | Creador escribe; staff no asignado no escribe |
| Staff no autorizado intenta reclamar | Acción rechazada |
| Staff autorizado reclama | Responsable guardado y overwrites actualizados |
| Otro miembro ordinario intenta ver ticket reclamado | Acceso denegado |
| Otro miembro ordinario intenta escribir | Acceso denegado |
| Creador y responsable conversan | Ambos pueden escribir |
| Responsable transfiere ticket | Nuevo responsable recibe acceso; anterior lo pierde según regla |
| Supervisor/administrador accede | Se aplica exactamente la excepción aprobada |
| Embed de apertura | Muestra usuario, encargado, bienvenida, respuestas, controles y banner al final |
| Embed de cierre | Muestra información de cierre y banner al final |
| Respuestas extensas | Se muestran completas, divididas si es necesario |
| Reinicio del bot | SQLite conserva datos y el bot vuelve a iniciar |
| Error al aplicar permisos | Operación no se confirma como exitosa |

## 13. Criterios de aceptación

El trabajo no se considerará terminado hasta que:

- Los equipos estén separados por IDs y tipos.
- Los permisos se apliquen realmente en Discord.
- No se pueda conversar antes de reclamar por parte del staff.
- Después de reclamar, solo conversen el creador y el responsable, salvo excepciones aprobadas.
- Los embeds muestren todas las respuestas.
- Los tres banners aparezcan en la ubicación definida.
- Las menciones correspondan al usuario y al equipo correcto.
- Las acciones estén protegidas por permisos.
- SQLite y las transcripciones funcionen.
- Las pruebas relevantes pasen.
- El bot arranque en X Systems con Node.js 24 y `index.js`, sin dashboard.

## 14. Fuera de alcance por ahora

- Dashboard web y autenticación OAuth.
- Hosting adicional, túneles o proxy externo.
- Servicios de transcripción alojada externos.
- Nuevas categorías, roles o IDs inventados.
- Rediseño o sustitución de assets sin aprobación.

## 15. Seguimiento

Al comenzar cada fase, actualizar este documento con:
- Estado: pendiente, en progreso, bloqueado o completado.
- Archivos modificados.
- Pruebas ejecutadas y resultados.
- Migraciones realizadas, si las hay.
- Riesgos y decisiones pendientes.

**Estado inicial de todas las fases: pendiente de auditoría e implementación.**
