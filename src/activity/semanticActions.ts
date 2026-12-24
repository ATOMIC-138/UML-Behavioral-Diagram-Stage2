type Pin = {id:string; dir:string; name?:string; type?:string; role?:string};
type Action = {
  id?:string; interaction?:string; handlerTrigger?:boolean;
  acceptEvent?:{eventRef:string; nodeId:string; interactionId?:string; resultPinId?:string};
  type:string; label?:string; pins?:Pin[];
  trigger?:string; timeExpression?:string;
  signalRef?:string; payload?:string; target?:string; payloadPinIds?:string[];
  exception?:string; valuePinId?:string;
};

export function actionKeys(type:unknown) {
  if (type === 'accept') return 'acceptEvent handlerTrigger';
  if (type === 'acceptTime') return 'trigger timeExpression';
  if (type === 'send') return 'signalRef payload target payloadPinIds';
  if (type === 'raise') return 'exception valuePinId';
  return '';
}
const inputs = (n:Action) => (n.pins ?? []).filter(p => p.dir === 'in' && p.role !== 'exception');

export function validateAction(n:Action) {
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
  } else throw Error('Unsupported action');
  validateAction({...n,...changes});
  return changes;
}

function fields(n:Action, esc:(s?:string)=>string, opt:(v:string,t:string,cur?:string)=>string) {
  const row = (label:string, html:string) => `<div class="row"><label>${label}</label>${html}</div>`;
  const text = (key:string,label:string,v?:string) => row(label,`<input aria-label="${label}" data-sem="${key}" value="${esc(v)}">`);
  const pins = inputs(n);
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
  } else return '';
  return html + '<button data-cmd="apply-action">套用 Action</button>';
}

export const actions = {fields, patch, validateAction, actionKeys};
