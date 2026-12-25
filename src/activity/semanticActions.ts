import { specialKinds } from './semanticRoles';

type Pin = {id:string; dir:string; name?:string; type?:string; role?:string};
const structuralOperations = ['read', 'write', 'add', 'remove', 'clear'] as const;
type StructuralOperation = typeof structuralOperations[number];
type StructuralFeature = { operation: StructuralOperation; featureRef: string; objectPinId: string; valuePinId?: string };
const linkOperations = ['create', 'destroy', 'read', 'clear'] as const;
type LinkAction = {
  operation: typeof linkOperations[number];
  associationRef: string;
  ends?: { endRef: string; pinId: string }[];
  resultEndRef?: string;
  objectPinId?: string;
};
type Action = {
  id?:string; interaction?:string; handlerTrigger?:boolean;
  acceptEvent?:{eventRef:string; nodeId:string; interactionId?:string; resultPinId?:string};
  type:string; label?:string; pins?:Pin[];
  trigger?:string; timeExpression?:string;
  signalRef?:string; payload?:string; target?:string; payloadPinIds?:string[];
  exception?:string; valuePinId?:string;
  structuralFeature?: StructuralFeature;
  linkAction?: LinkAction;
};

export const isDataAction = (type: unknown): type is 'structuralFeature' | 'linkAction' =>
  type === 'structuralFeature' || type === 'linkAction';

export function actionKeys(type:unknown) {
  if (type === 'accept') return 'acceptEvent handlerTrigger';
  if (type === 'acceptTime') return 'trigger timeExpression';
  if (type === 'send') return 'signalRef payload target payloadPinIds';
  if (type === 'raise') return 'exception valuePinId';
  if (isDataAction(type)) return type;
  return '';
}
const inputs = (n:Action) => (n.pins ?? []).filter(p => p.dir === 'in' && p.role !== 'exception');
const isReference = (value: unknown): value is string => typeof value === 'string' && !!value.trim();
const valueDirection = (operation: StructuralOperation) => operation === 'read' ? 'out' : 'in';

function requirePin(n: Action, id: unknown, dir: 'in' | 'out', role: string) {
  if (!isReference(id) || !n.pins?.some(pin => pin.id === id && pin.dir === dir && pin.role !== 'exception')) {
    throw Error(`Choose an ${dir === 'in' ? 'input' : 'output'} pin for ${role}.`);
  }
}

export function validateAction(n:Action) {
  if (n.type === 'structuralFeature' && n.structuralFeature !== undefined) {
    const binding = n.structuralFeature;
    if (!binding || !structuralOperations.includes(binding.operation) || !isReference(binding.featureRef)) {
      throw Error('Choose a structural feature operation and enter a feature reference.');
    }
    requirePin(n, binding.objectPinId, 'in', 'the object');
    if (binding.operation === 'clear') {
      if (binding.valuePinId !== undefined) throw Error('Clear uses only an object pin.');
    } else {
      requirePin(n, binding.valuePinId, valueDirection(binding.operation), 'the value');
      if (binding.valuePinId === binding.objectPinId) throw Error('Choose different object and value pins.');
    }
  }
  if (n.type === 'linkAction' && n.linkAction !== undefined) {
    const binding = n.linkAction;
    if (!binding || !linkOperations.includes(binding.operation) || !isReference(binding.associationRef)) {
      throw Error('Choose a link operation and enter an association reference.');
    }
    const { operation, ends, resultEndRef, objectPinId } = binding;
    if (operation === 'clear') {
      requirePin(n, objectPinId, 'in', 'the object');
      if (ends !== undefined || resultEndRef !== undefined) throw Error('Clear association uses only an object pin.');
    } else {
      if (objectPinId !== undefined || !Array.isArray(ends) || ends.length !== 2 ||
          !ends.every(end => end && isReference(end.endRef)) || ends[0].endRef.trim() === ends[1].endRef.trim()) {
        throw Error('Enter two distinct association end references.');
      }
      if (operation === 'read' ? !ends.some(end => end.endRef === resultEndRef) : resultEndRef !== undefined) {
        throw Error('Read link requires one result end.');
      }
      for (const end of ends) requirePin(n, end.pinId, end.endRef === resultEndRef ? 'out' : 'in', end.endRef);
      if (ends[0].pinId === ends[1].pinId) throw Error('Choose a different pin for each association end.');
    }
  }
  if (n.type === 'accept' && n.acceptEvent !== undefined) {
    const binding = n.acceptEvent;
    if (n.handlerTrigger || !binding || !n.id || binding.nodeId !== n.id ||
        binding.interactionId !== n.interaction || typeof binding.eventRef !== 'string' || !binding.eventRef.trim())
      throw Error('Invalid Accept Event occurrence or event reference.');
    if (binding.resultPinId !== undefined && !n.pins?.some(p =>
      p.dir === 'out' && p.id && p.id === binding.resultPinId))
      throw Error('Choose an output pin on this Accept Event action.');
  }
  const pins = inputs(n);
  const check = (ids:string[]) => {
    if (!Array.isArray(ids) || new Set(ids).size !== ids.length ||
        ids.some(id => !id || !pins.some(p => p.id === id))) throw Error('Choose an existing input pin.');
  };
  if (n.type === 'acceptTime' && (n.trigger != null || n.timeExpression != null)) {
    if (!['relative','absolute'].includes(n.trigger ?? '') || !n.timeExpression?.trim())
      throw Error('Choose a trigger and enter a time expression.');
  }
  if (n.type === 'send') {
    if (n.payloadPinIds != null) check(n.payloadPinIds);
    for (const value of [n.signalRef,n.payload,n.target])
      if (value != null && typeof value !== 'string') throw Error('Invalid signal field.');
  }
  if (n.type === 'raise' && n.valuePinId != null) {
    check([n.valuePinId]);
    if (!n.exception?.trim()) throw Error('Enter an exception type.');
    const bound = pins.find(p => p.id === n.valuePinId);
    if (bound?.type && bound.type !== n.exception) throw Error('Change the type and value pin together.');
  }
}

// Collect all fields before changing the node so the entire edit has one history entry.
function patch(n:Action, value:(field:string)=>string, selected:string[]) {
  let changes:Partial<Action>;
  if (n.type === 'accept') {
    if (!n.id || n.handlerTrigger) throw Error('Handler triggers are edited through their source.');
    const eventRef = value('eventRef').trim();
    const resultPinId = value('resultPinId');
    changes = {acceptEvent: {eventRef, nodeId:n.id,
      ...(n.interaction ? {interactionId:n.interaction} : {}),
      ...(resultPinId ? {resultPinId} : {})}};
  } else if (n.type === 'acceptTime') {
    const trigger = value('trigger'), timeExpression = value('timeExpression').trim();
    changes = {trigger, timeExpression, label:(trigger === 'absolute' ? 'at ' : 'after ') + timeExpression};
  } else if (n.type === 'send') {
    const signalRef = value('signalRef').trim();
    if (!signalRef) throw Error('Enter a signal reference.');
    changes = {signalRef, payload:value('payload'), target:value('target').trim(), payloadPinIds:selected};
  } else if (n.type === 'raise') {
    const exception = value('exception').trim(), valuePinId = value('valuePinId');
    if (!inputs(n).some(p => p.id === valuePinId)) throw Error('Choose an existing input pin.');
    const pins = n.pins?.map(p => {
      if (p.id === valuePinId) return {...p, role:'value', type:exception};
      if (p.role !== 'value') return p;
      const copy = {...p};
      delete copy.role;
      return copy;
    });
    changes = {exception, valuePinId, pins, label:'raise ' + exception};
  } else if (n.type === 'structuralFeature') {
    const operation = value('structuralOperation') as StructuralOperation;
    changes = {structuralFeature: {
      operation, featureRef: value('featureRef').trim(), objectPinId: value('objectPinId'),
      ...(operation === 'clear' ? {} : {valuePinId: value('structuralValuePinId')}),
    }};
  } else if (n.type === 'linkAction') {
    const operation = value('linkOperation') as LinkAction['operation'];
    const associationRef = value('associationRef').trim();
    if (operation === 'clear') {
      changes = {linkAction: { operation, associationRef, objectPinId: value('linkObjectPinId') }};
    } else {
      const ends = ['first', 'second'].map(end => ({ endRef: value(end + 'EndRef').trim(), pinId: value(end + 'EndPinId') }));
      const resultEnd = value('linkResultEnd');
      changes = {linkAction: { operation, associationRef, ends, ...(operation === 'read' && resultEnd
        ? {resultEndRef: ends[resultEnd === 'first' ? 0 : 1].endRef} : {}) }};
    }
  } else throw Error('Unsupported action');
  validateAction({...n,...changes});
  return changes;
}

function fields(n:Action, esc:(s?:string)=>string, opt:(v:string,t:string,cur?:string)=>string) {
  const row = (label:string, html:string) => `<div class="row"><label>${label}</label>${html}</div>`;
  const text = (key:string,label:string,v?:string) => row(label,`<input aria-label="${label}" data-sem="${key}" value="${esc(v)}">`);
  const pins = inputs(n);
  const select = (key: string, label: string, options: string) =>
    row(label, `<select aria-label="${label}" data-sem="${key}">${options}</select>`);
  const pinOptions = (choices: Pin[], current = '') => opt('', '選擇 Pin', current) + choices.map(p =>
    opt(p.id, `${p.dir === 'in' ? 'Input' : 'Output'} · ${p.name || p.id}`, current)).join('');
  const forOperations = (operations: readonly string[], current: string, html: string) =>
    `<div data-action-operations="${operations.join(' ')}" ${operations.includes(current) ? '' : 'hidden'}>${html}</div>`;
  let html = '';
  if (n.type === 'accept') {
    if (n.handlerTrigger) return '<p>Handler trigger · 請從程序代數編輯處理範圍與事件。</p>';
    const binding = n.acceptEvent;
    const outputs = (n.pins ?? []).filter(p => p.dir === 'out');
    html = text('eventRef','Accepted Event',binding?.eventRef ?? n.interaction ?? n.label)
      + row('Result Pin',`<select data-sem="resultPinId">${opt('', '未綁定', binding?.resultPinId ?? '')}${outputs.map(p =>
        opt(p.id, (p.name ?? '') + ' (' + p.id + ')', binding?.resultPinId)).join('')}</select>`)
      + `<p class="muted small">Occurrence · ${esc(n.id)}${n.interaction ? ' · ' + esc(n.interaction) : ''}</p>`;
  } else if (n.type === 'acceptTime') {
    const match = /^(after|at)\s+(.+)$/i.exec(n.label ?? '');
    const mode = n.trigger ?? (match?.[1].toLowerCase() === 'at' ? 'absolute' : 'relative');
    html = row('Trigger',`<select data-sem="trigger">${opt('relative','Relative',mode)}${opt('absolute','Absolute',mode)}</select>`)
      + text('timeExpression','Time Expression',n.timeExpression ?? match?.[2]);
  } else if (n.type === 'send') {
    html = text('signalRef','Signal Reference',n.signalRef ?? n.label)
      + row('Payload',`<textarea data-sem="payload">${esc(n.payload)}</textarea>`)
      + text('target','Target',n.target)
      + pins.map(p => `<label><input type="checkbox" data-sem="payloadPin" value="${esc(p.id)}" ${n.payloadPinIds?.includes(p.id) ? 'checked' : ''}> Payload · ${esc(p.name)} (${esc(p.id)})</label>`).join('');
  } else if (n.type === 'raise') {
    const bound = n.valuePinId ?? pins.find(p => p.role === 'value')?.id;
    html = text('exception','Exception Type',n.exception)
      + row('Value Pin',`<select data-sem="valuePinId">${pins.map(p => opt(p.id,(p.name ?? '')+' ('+p.id+')',bound)).join('')}</select>`);
    if (!pins.length) return '<p>Add an input pin in Pins to bind the exception value.</p>';
  } else if (n.type === 'structuralFeature') {
    const binding = n.structuralFeature;
    const operation = binding?.operation ?? 'read';
    html = select('structuralOperation', 'Structural Feature Operation', structuralOperations.map(op =>
      opt(op, op, operation)).join(''))
      + text('featureRef', 'Structural Feature Reference', binding?.featureRef)
      + select('objectPinId', 'Object Pin', pinOptions(pins, binding?.objectPinId))
      + forOperations(['read', 'write', 'add', 'remove'], operation, select('structuralValuePinId', 'Value / Result Pin', pinOptions(
        (n.pins ?? []).filter(p => p.role !== 'exception'), binding?.valuePinId))
        + '<p class="muted small">Read 使用輸出 Pin。Write、Add 和 Remove 使用另一個輸入 Pin。</p>');
  } else if (n.type === 'linkAction') {
    const binding = n.linkAction;
    const operation = binding?.operation ?? 'create';
    const resultEnd = !binding?.resultEndRef ? '' : binding.resultEndRef === binding.ends?.[0].endRef ? 'first' : 'second';
    const endFields = (key: 'first' | 'second', label: string, index: number) => {
      const end = binding?.ends?.[index];
      return text(key + 'EndRef', label + ' Reference', end?.endRef) + select(key + 'EndPinId', label + ' Pin',
        pinOptions((n.pins ?? []).filter(p => p.role !== 'exception'), end?.pinId));
    };
    html = select('linkOperation', 'Link Operation', linkOperations.map(op => opt(op, op, operation)).join(''))
      + text('associationRef', 'Association Reference', binding?.associationRef)
      + forOperations(['create', 'destroy', 'read'], operation,
        endFields('first', 'First End', 0) + endFields('second', 'Second End', 1))
      + forOperations(['read'], operation, select('linkResultEnd', 'Result End',
        opt('', '選擇連結端', resultEnd) + opt('first', 'First End', resultEnd) + opt('second', 'Second End', resultEnd))
        + '<p class="muted small">Result End 使用輸出 Pin，另一端使用輸入 Pin。</p>')
      + forOperations(['clear'], operation, select('linkObjectPinId', 'Object Pin', pinOptions(pins, binding?.objectPinId)));
  } else return '';
  return html + '<button data-cmd="apply-action">套用 Action</button>';
}

export const actions = {specialKinds, fields, patch, validateAction, actionKeys, isDataAction};
