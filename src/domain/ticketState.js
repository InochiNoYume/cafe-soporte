'use strict';

const OPEN = 'open';
const CLOSED = 'closed';
const PRIORITIES = new Set(['low', 'medium', 'high', 'urgent']);

class TicketDomainError extends Error {
  constructor(code, message) {
    super(message);
    this.name = 'TicketDomainError';
    this.code = code;
  }
}

function requireTicket(ticket) {
  if (!ticket || typeof ticket !== 'object' || !ticket.channel_id) {
    throw new TicketDomainError('INVALID_TICKET', 'Se requiere un ticket válido con channel_id.');
  }
  if (![OPEN, CLOSED].includes(ticket.status)) {
    throw new TicketDomainError('INVALID_STATUS', 'El estado del ticket no es válido.');
  }
}

function requireActor(actorId) {
  if (typeof actorId !== 'string' || !/^\d{17,20}$/.test(actorId)) {
    throw new TicketDomainError('INVALID_ACTOR', 'Se requiere un identificador de Discord válido.');
  }
}

function copyTicket(ticket) {
  requireTicket(ticket);
  return { ...ticket };
}

/** Pure state transition. Authorization and Discord side effects belong to the application layer. */
function transitionTicket(ticket, command, payload = {}) {
  const next = copyTicket(ticket);
  const now = Number.isFinite(payload.now) ? payload.now : Date.now();
  const actorId = payload.actorId;

  switch (command) {
    case 'claim':
      requireActor(actorId);
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'No se puede reclamar un ticket cerrado.');
      if (next.claimed_by) throw new TicketDomainError('ALREADY_CLAIMED', 'El ticket ya tiene responsable.');
      next.claimed_by = actorId;
      next.claimed_at = now;
      break;
    case 'release':
      requireActor(actorId);
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'No se puede liberar un ticket cerrado.');
      if (!next.claimed_by) throw new TicketDomainError('NOT_CLAIMED', 'El ticket no tiene responsable.');
      if (next.claimed_by !== actorId && payload.canManage !== true) throw new TicketDomainError('NOT_OWNER', 'Solo el responsable o un supervisor puede liberar el ticket.');
      next.claimed_by = null;
      next.claimed_at = null;
      break;
    case 'transfer':
      requireActor(actorId);
      requireActor(payload.assigneeId);
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'No se puede transferir un ticket cerrado.');
      if (!next.claimed_by) throw new TicketDomainError('NOT_CLAIMED', 'Primero debe reclamarse el ticket.');
      if (next.claimed_by !== actorId && payload.canManage !== true) throw new TicketDomainError('NOT_OWNER', 'Solo el responsable o un supervisor puede transferir el ticket.');
      next.claimed_by = payload.assigneeId;
      next.claimed_at = now;
      break;
    case 'close':
      requireActor(actorId);
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'El ticket ya está cerrado.');
      next.status = CLOSED;
      next.closed_by = actorId;
      next.closed_at = now;
      next.close_reason = typeof payload.reason === 'string' ? payload.reason : null;
      break;
    case 'reopen':
      requireActor(actorId);
      if (next.status !== CLOSED) throw new TicketDomainError('TICKET_OPEN', 'El ticket ya está abierto.');
      next.status = OPEN;
      next.closed_by = null;
      next.closed_at = null;
      next.close_reason = null;
      next.last_activity = now;
      break;
    case 'lock':
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'No se puede bloquear un ticket cerrado.');
      if (next.locked) throw new TicketDomainError('ALREADY_LOCKED', 'El ticket ya está bloqueado.');
      next.locked = 1;
      break;
    case 'unlock':
      if (next.status !== OPEN) throw new TicketDomainError('TICKET_CLOSED', 'No se puede desbloquear un ticket cerrado.');
      if (!next.locked) throw new TicketDomainError('NOT_LOCKED', 'El ticket no está bloqueado.');
      next.locked = 0;
      break;
    case 'setPriority':
      if (!PRIORITIES.has(payload.priority)) throw new TicketDomainError('INVALID_PRIORITY', 'La prioridad indicada no es válida.');
      next.priority = payload.priority;
      break;
    case 'setType':
      if (typeof payload.type !== 'string' || !/^[a-z0-9_-]{1,64}$/.test(payload.type)) throw new TicketDomainError('INVALID_TYPE', 'El tipo de ticket no es válido.');
      next.type = payload.type;
      break;
    default:
      throw new TicketDomainError('UNKNOWN_COMMAND', `Operación de ticket desconocida: ${String(command)}`);
  }

  return next;
}

module.exports = { OPEN, CLOSED, PRIORITIES, TicketDomainError, transitionTicket };