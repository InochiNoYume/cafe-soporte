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

### Hallazgos verificados en el código (auditoría inicial)

- El mensaje de apertura actualmente utiliza botones separados para cerrar, reclamar/liberar y mover; el selector desplegable existente se usa para elegir el tipo destino al mover el ticket, no para todas las acciones del staff.
- `src/utils/ticketActions.js` construye esas filas mediante `buildTicketButtons()` y `buildClosedButtons()`.
- Las acciones de reclamar/liberar ya tienen handlers y funciones compartidas, por lo que el nuevo selector debe reutilizarlas en vez de duplicarlas.
- En `createTicketChannel()`, los roles de staff reciben actualmente `ViewChannel` y `SendMessages` permitidos desde la apertura. Esto no coincide con la política deseada de staff observador hasta reclamar.
- En `performClaim()`, el estado se guarda en SQLite y se actualizan tema/mensaje/categoría, pero no se aplican overwrites que limiten el acceso al responsable asignado.
- En `performUnclaim()`, se limpia la asignación y se refresca el mensaje, pero tampoco se restauran permisos de canal porque no se modifican actualmente al reclamar.
- El check `client.isStaffIn()` valida el equipo del tipo de ticket para las interacciones; el permiso global Administrator de Discord sigue siendo una excepción inevitable a los overwrites.
- El movimiento de ticket modifica permisos de roles y categoría, por lo que deberá adaptarse al estado reclamado para no reabrir acceso de conversación a todo el equipo.

**Conclusión de auditoría inicial:** la reclamación actual no implementa el aislamiento de canal acordado. La corrección de overwrites es requisito previo al despliegue y se probará antes de habilitar el nuevo menú como interfaz definitiva.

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

La implementación se preparará para recibir estos datos sin tener que reescribir el bot. Los IDs pueden entregarse después; no deben publicarse tokens ni secretos.

| Dato | Qué necesitamos exactamente | Ejemplo de formato (ficticio) |
|---|---|---|
| Tipos de ticket | Nombre visible y propósito de cada categoría | Soporte general — dudas sobre el servidor |
| Categoría Discord | ID de la categoría donde se crearán los canales | `123456789012345678` |
| Equipo responsable | Uno o varios roles que pueden ver y atender ese tipo | `ID_ROL_SOPORTE` |
| Moderadores especializados | Roles autorizados para ese tipo, si son distintos del equipo | `ID_ROL_MODERACION` |
| Administradores | IDs de usuarios o rol con autoridad global dentro del bot | ID de usuario/rol |
| Supervisores | IDs de usuarios o rol, y qué excepciones tienen | Ver todos / intervenir / solo auditar |
| Panel de tickets | ID del canal donde se publica el panel | ID de canal |
| Registros | ID del canal donde se publican los logs | ID de canal |
| Formulario | Preguntas exactas, orden, obligatoria/opcional y tipo de respuesta | Respuesta corta / párrafo |
| Bienvenida | Texto que verá el usuario al abrir cada tipo | Mensaje por categoría |
| Cierre y reapertura | Quién puede ejecutar cada acción y si exige motivo | Responsable / supervisor |
| Transferencias | Quién puede transferir y a qué equipos/miembros | Solo supervisores / staff |
| Participantes | Quién puede añadir o retirar usuarios | Staff asignado |
| Prioridades y bloqueo | Niveles disponibles y quién puede cambiarlos | Baja / normal / alta |
| Horarios | Zona horaria, días y horario de atención, si se desea SLA | America/Santiago |
| Banners | Archivo aprobado para panel, ticket abierto y ticket cerrado | Tres imágenes independientes |

**Plantilla de categorías para completar con los managers:**

| Tipo | Nombre visible | ID categoría | Roles staff (IDs) | Roles moderadores (IDs) | Preguntas |
|---|---|---|---|---|---|
| Tipo 1 | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente |
| Tipo 2 | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente |
| Tipo 3 | Pendiente | Pendiente | Pendiente | Pendiente | Pendiente |

También deben responder estas decisiones de permisos:

1. ¿Los supervisores pueden ver todos los tickets, incluso los reclamados?
2. ¿Los supervisores pueden escribir/intervenir en cualquier ticket?
3. ¿El administrador del bot tendrá acceso global aunque no tenga rol de staff del tipo?
4. ¿Al reclamar, el responsable será el único staff ordinario con acceso, además del usuario creador?
5. ¿Quién puede liberar, transferir, cerrar, reabrir y eliminar?
6. ¿Un ticket transferido elimina el acceso del encargado anterior inmediatamente?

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

### Menú desplegable único de gestión del staff

El mensaje principal del ticket tendrá un selector de acciones (String Select Menu) para el equipo, en lugar de dejar la gestión repartida en varias filas de botones. El selector debe estar en el mismo mensaje del embed principal, debajo de la información y las respuestas, y antes del banner inferior cuando la estructura de Discord lo permita. Si Discord exige componentes en el mensaje fuera del embed, se mantendrá esa relación visual sin fingir que el menú forma parte del contenido del embed.

El menú se actualizará según el estado y la asignación:

**Ticket abierto y sin asignar**
- Reclamar ticket.
- Transferir/asignar a otro miembro autorizado (si se habilita esta acción sin reclamar).
- Cambiar categoría/tipo.
- Añadir o quitar participantes.
- Cambiar prioridad.
- Añadir nota interna.
- Bloquear/desbloquear, si está habilitado.
- Cerrar ticket.

**Ticket abierto y asignado**
- Mostrar el responsable actual en el embed.
- Transferir responsable.
- Liberar ticket (si el responsable o un supervisor autorizado puede hacerlo).
- Cambiar categoría/tipo.
- Añadir o quitar participantes.
- Cambiar prioridad.
- Añadir nota interna.
- Bloquear/desbloquear, si está habilitado.
- Cerrar ticket.

**Ticket cerrado**
- Reabrir ticket.
- Eliminar ticket, siempre con confirmación y permiso explícito.

Las opciones se filtrarán por permisos, pero cada interacción volverá a validar la autorización en el servidor. Ocultar una opción no es una medida de seguridad. Las acciones destructivas o que alteran el acceso requerirán confirmación cuando corresponda.

### Acciones previstas y reutilización

- Reclamar y liberar.
- Transferir responsable.
- Cerrar y reabrir.
- Cambiar tipo/categoría.
- Bloquear y desbloquear, si la implementación actual lo soporta.
- Añadir y quitar participantes.
- Cambiar prioridad.
- Añadir notas internas.

Antes de implementar una acción se reutilizará su componente/servicio actual si ya existe; no se duplicará la lógica en el nuevo menú. Las notas internas nunca deben confundirse con mensajes visibles para el usuario. Cada acción tendrá autorización comprobada, respuesta de error y registro de auditoría.

### Límites de Discord y comportamiento del selector

- Discord permite un máximo de 25 opciones por selector y 5 filas de componentes por mensaje.
- El menú debe tener placeholder claro, etiquetas breves y descripciones útiles.
- Si el conjunto de acciones supera el límite, agrupar acciones relacionadas en submenús o dividirlas por contexto; no eliminar funciones silenciosamente.
- Evitar mostrar acciones incompatibles con el estado actual.
- Tras una acción, editar el mensaje principal para refrescar responsable, estado y opciones.
- Manejar interacciones caducadas, doble clic y cambios simultáneos de estado sin confirmar operaciones duplicadas.
- El mensaje principal y sus componentes deben sobrevivir a reinicios; las interacciones deben recuperar el ticket desde SQLite y comprobar su estado actual.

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

### Fase 2 — Permisos reales de reclamación y transferencia
- Aplicar overwrites reales en Discord al reclamar.
- Garantizar acceso de conversación al creador y responsable.
- Mantener al resto del staff ordinario fuera del canal reclamado.
- Aplicar las excepciones de supervisores/administradores confirmadas.
- Actualizar permisos al liberar o transferir y revertir/abortar si falla la operación.
- Registrar la operación solo después de completar la actualización de permisos.

### Fase 3 — Menú desplegable de acciones
- Sustituir la gestión dispersa por un selector contextual dentro del mensaje principal.
- Reutilizar los handlers existentes de reclamar, liberar, mover, cerrar, reabrir y eliminar.
- Integrar las demás acciones disponibles (participantes, prioridad, bloqueo y notas) sin duplicar lógica.
- Mostrar solo acciones válidas para estado, responsable y permisos.
- Refrescar embed y menú después de cada acción.
- Probar límites de componentes, interacciones simultáneas y reinicios.

### Fase 4 — Panel y formularios
- Formalizar IDs y reglas de acceso.
- Implementar separación por tipo.
- Implementar modo sin reclamar: creador escribe, staff autorizado observa.
- Implementar modo reclamado: creador y responsable conversan; aplicar excepciones confirmadas.
- Probar transferencias, liberaciones y fallos de actualización de permisos.

### Fase 3 — Panel y formularios
- Configurar tipos y estados habilitados.
- Personalizar preguntas y validaciones.
- Confirmar publicación y actualización del panel.

### Fase 5 — Embeds y banners
- Diseñar el embed principal completo.
- Mostrar responsable y estado.
- Renderizar todas las preguntas y respuestas.
- Añadir banner al final según estado.
- Revisar diseño en móvil y escritorio.

### Fase 6 — Acciones y notificaciones
- Verificar cada botón y menú.
- Aplicar autorización en cada interacción.
- Configurar menciones al usuario y al rol correcto.
- Añadir mensajes de transferencia, cierre y reapertura.

### Fase 7 — Registros y estabilidad
- Revisar transcripciones y logs.
- Validar persistencia SQLite.
- Validar migraciones y recuperación tras reinicio.
- Mejorar mensajes de error y diagnóstico.

### Fase 8 — Pruebas y despliegue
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

**Seguimiento actualizado (21-12-2026):**
- Fase 1 — Auditoría técnica: completada a nivel de revisión de código. Se revisaron los handlers principales, el ciclo de vida de tickets, comprobación de staff, configuración, registro de componentes y capa de base de datos.
- Fase 2 — Permisos: implementación de código completada en la PR #8. Incluye modo de solo lectura antes de reclamar, aislamiento de roles y overwrites individuales al reclamar, liberación, transferencia, protección de hilos y reconciliación de tickets abiertos al iniciar el bot. Pendiente de pruebas de integración en el servidor real.
- Fase 3 — Menú desplegable unificado: implementación de código completada en la PR #8 para reclamar, liberar, transferir, cambiar tipo, cerrar, reabrir, eliminar, prioridad, bloqueo, notas y participantes.
- Panel y formularios — avances en la PR #8: el ejemplo usa BUTTON como opción predeterminada para ofrecer selección privada de tipos; se documenta la diferencia de privacidad con SELECT_MENU. Las preguntas admiten `required`, `minLength` y `maxLength`, con validación de configuración y de respuestas. Se añadieron pruebas automatizadas; la nueva ejecución de CI está pendiente.
- Fase 5 — Embeds y banners: implementación de código completada en la PR #8. El resumen mantiene usuario, encargado, estado, tipo y respuestas; los banners de estado son opcionales y se publican después del menú. Falta incorporar los archivos gráficos aprobados.
- Fase 6 — Acciones y notificaciones: implementación de código completada en la PR #8. Se incluyen menciones al creador y al equipo del tipo, y respuestas de interacción posteriores a la operación.
- Fase 8 — Pruebas y despliegue: suite automatizada aprobada en Node.js 24 y 26 aprobaron previamente 487/487 pruebas en cada versión. Se añadieron pruebas nuevas para formularios y configuración; la nueva ejecución de CI está pendiente. CodeQL, Secret Scanning y Docker Image deben confirmarse para el último commit. Falta la prueba de integración en un servidor de prueba.
- PR de implementación: https://github.com/InochiNoYume/cafe-soporte/pull/8 (Draft, sin fusionar).
- Configuración de entorno: reservada para la fase final, como acordó el propietario del proyecto.
- Datos pendientes: excepciones de supervisores/administradores y archivos gráficos definitivos.

Los cambios de la PR #8 no se consideran terminados ni desplegables hasta que CI pase, se revisen los resultados y se completen las decisiones pendientes.
