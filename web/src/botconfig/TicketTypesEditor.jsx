// Composite editor for config.jsonc → ticketTypes[] (up to 25), each with a
// nested questions[] builder (up to 5). Scalar fields reuse FormRenderer by
// building a field list for the given array index.

import { CaretRight, Plus, Ticket, Trash } from '@/components/icons.jsx';
import { PRIORITY_OPTIONS, QUESTION_STYLE_OPTIONS, DEFAULT_TICKET_TYPE, DEFAULT_QUESTION } from './schema.js';
import { getAtPath } from './jsoncEdit.js';
import FormRenderer from './FormRenderer.jsx';
import { Button } from '@/components/ui/button.jsx';
import { useI18n } from '../i18n.jsx';

const MAX_TYPES = 25;
const MAX_QUESTIONS = 5;

function typeFields(i, es) {
  const priorities = es ? [{ value: 'low', label: 'Baja' }, { value: 'medium', label: 'Media' }, { value: 'high', label: 'Alta' }, { value: 'urgent', label: 'Urgente' }] : PRIORITY_OPTIONS;
  const b = (k) => ['ticketTypes', i, k];
  return [
    { path: b('enabled'), kind: 'toggle', defaultValue: true, label: es ? 'Tipo activo' : 'Active type', help: es ? 'Desactívalo para ocultarlo sin borrar su configuración.' : 'Turn off to hide this type without deleting its configuration.' },
    { path: b('codeName'), kind: 'text', label: es ? 'Nombre interno' : 'Code name', help: es ? 'En minúsculas; se utiliza internamente.' : 'Lowercase, used internally.' },
    { path: b('name'), kind: 'text', label: es ? 'Nombre visible' : 'Display name' },
    { path: b('description'), kind: 'text', label: es ? 'Descripción' : 'Description' },
    { path: b('emoji'), kind: 'emoji', label: 'Emoji' },
    { path: b('color'), kind: 'color', label: 'Color' },
    { path: b('categoryId'), kind: 'text', idKind: 'category', label: es ? 'ID de categoría' : 'Category ID' },
    { path: b('priority'), kind: 'select', options: priorities, label: es ? 'Prioridad inicial' : 'Start priority' },
    { path: b('ticketNameOption'), kind: 'text', label: es ? 'Plantilla del nombre del canal' : 'Channel name template', help: es ? 'USERNAME, USERID, TICKETCOUNT o vacío para usar el nombre predeterminado.' : 'USERNAME, USERID, TICKETCOUNT or empty for default.' },
    { path: b('customDescription'), kind: 'textarea', label: es ? 'Mensaje personalizado al abrir' : 'Custom opening message' },
    { path: b('cantAccess'), kind: 'idList', idKind: 'role', label: es ? 'Roles que no pueden abrir este tipo' : 'Roles that cannot open this type' },
    { path: b('requiredRoles'), kind: 'idList', idKind: 'role', label: es ? 'Roles necesarios para abrir este tipo' : 'Roles required to open this type', help: es ? 'Vacío = todos. De lo contrario, se necesita al menos uno de estos roles.' : 'Empty = everyone; otherwise members need at least one listed role.' },
    { path: b('staffRoles'), kind: 'idList', idKind: 'role', label: es ? 'Roles de soporte específicos' : 'Type-specific staff roles' },
    { path: b('askQuestions'), kind: 'toggle', label: es ? 'Hacer preguntas al abrir' : 'Ask questions on open' },
  ];
}

function questionFields(ti, qi, es) {
  const styles = es ? [{ value: 'SHORT', label: 'Corta (una línea)' }, { value: 'PARAGRAPH', label: 'Párrafo (varias líneas)' }] : QUESTION_STYLE_OPTIONS;
  const b = (k) => ['ticketTypes', ti, 'questions', qi, k];
  return [
    { path: b('label'), kind: 'text', label: es ? 'Etiqueta' : 'Label' },
    { path: b('placeholder'), kind: 'text', label: es ? 'Texto de ejemplo' : 'Placeholder' },
    { path: b('style'), kind: 'select', options: styles, label: es ? 'Formato' : 'Style' },
    { path: b('maxLength'), kind: 'number', min: 1, label: es ? 'Longitud máxima' : 'Max length' },
  ];
}

export default function TicketTypesEditor({ model, edit, append, remove, issues }) {
  const { lang } = useI18n();
  const es = lang === 'es';
  const types = getAtPath(model, ['ticketTypes']) ?? [];

  return (
    <div className="flex flex-col gap-3">
      {types.map((t, i) => {
        const tt = t ?? {};
        const name = tt.name || tt.codeName || `#${i + 1}`;
        const questions = Array.isArray(tt.questions) ? tt.questions : [];
        const asks = Boolean(tt.askQuestions);
        return (
          <div key={i} className="relative">
          <details className="group rounded-lg border bg-card shadow-card" open={i === 0}>
            <summary className="flex min-h-12 cursor-pointer list-none items-center gap-2.5 rounded-lg px-4 py-2.5 font-semibold hover:bg-muted/60 [&::-webkit-details-marker]:hidden pr-14">
              <span className="flex min-w-0 items-center gap-2.5">
                <CaretRight className="size-4 shrink-0 text-muted-foreground transition-transform duration-150 group-open:rotate-90" />
                {tt.emoji ? <span aria-hidden="true">{tt.emoji}</span> : <Ticket className="size-5 shrink-0 text-muted-foreground" />}
                <span className="truncate">{name}</span>
              </span>
            </summary>
            <div className="flex flex-col gap-5 border-t px-4 pt-4 pb-5">
              <FormRenderer model={model} fields={typeFields(i, es)} onEdit={edit} issues={issues} />

              {asks && (
                <div className="grid gap-3 border-t pt-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h4 className="font-semibold">{es ? 'Preguntas' : 'Questions'} ({questions.length}/{MAX_QUESTIONS})</h4>
                    <Button type="button" variant="outline" size="sm" disabled={questions.length >= MAX_QUESTIONS}
                      onClick={() => append(['ticketTypes', i, 'questions'], DEFAULT_QUESTION)}><Plus />{es ? 'Pregunta' : 'Question'}</Button>
                  </div>
                  <div className="flex flex-col gap-3">
                    {questions.map((_, qi) => (
                      <div key={qi} className="rounded-md border bg-muted/40 p-3">
                        <div className="mb-2 flex items-center justify-between">
                          <span className="font-mono text-small text-muted-foreground">#{qi + 1}</span>
                          <button type="button" className="tap-target inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-danger"
                            onClick={() => remove(['ticketTypes', i, 'questions'], qi)} aria-label={`${es ? 'Eliminar pregunta' : 'Remove question'} #${qi + 1}`} title={es ? 'Eliminar pregunta' : 'Remove question'}>
                            <Trash className="size-5" />
                          </button>
                        </div>
                        <FormRenderer model={model} fields={questionFields(i, qi, es)} onEdit={edit} issues={issues} />
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          </details>
          <button type="button" className="tap-target absolute top-1.5 right-2 inline-flex size-9 cursor-pointer items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-danger"
            onClick={() => remove(['ticketTypes'], i)} aria-label={`${es ? 'Eliminar tipo' : 'Remove type'}: ${name}`} title={es ? 'Eliminar tipo' : 'Remove type'}>
            <Trash className="size-5" />
          </button>
        </div>
        );
      })}

      <Button type="button" variant="outline" className="justify-center" disabled={types.length >= MAX_TYPES}
        onClick={() => append(['ticketTypes'], DEFAULT_TICKET_TYPE)}>
        <Plus /> {es ? 'Añadir tipo de ticket' : 'Add ticket type'} ({types.length}/{MAX_TYPES})
      </Button>
    </div>
  );
}
