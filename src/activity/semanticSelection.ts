/** Inline, document-local reference. The containing object node or flow owns the binding. */
export type SelectionBehavior = { id: string; reference: string };
type Owner = { id:string; type?:unknown; kind?:unknown; label?:string; name?:string; selectionBehavior?:SelectionBehavior };
type Document = { nodes:Owner[]; edges:Owner[] };
type Selected = { kind:string; id:string };

export function validateSelectionBehavior(value:unknown, allowed:boolean) {
  if (value === undefined) return;
  const b = value as SelectionBehavior;
  if (!allowed || !b || typeof b.id !== 'string' || !b.id.trim() ||
      typeof b.reference !== 'string' || !b.reference.trim() || Object.keys(b).length !== 2)
    throw Error('Invalid selection behavior reference or owner.');
}

export function objectOwner(type:unknown) {
  return type === 'object' || type === 'centralBuffer' || type === 'dataStore';
}

export function validateSelectionOwners(input:{nodes:Record<string,unknown>[]; edges:Record<string,unknown>[]}) {
  for (const n of input.nodes) validateSelectionBehavior(n.selectionBehavior, objectOwner(n.type));
  for (const e of input.edges) validateSelectionBehavior(e.selectionBehavior, e.kind === 'object');
}

function owners(doc:Document) {
  return [
    ...doc.nodes.filter(n => objectOwner(n.type)).map(row => ({kind:'node',row})),
    ...doc.edges.filter(e => e.kind === 'object').map(row => ({kind:'edge',row})),
  ];
}

function fields(doc:Document, selected:Selected, esc:(s:string)=>string) {
  if (selected.kind !== 'node' && selected.kind !== 'edge') return '';
  const list = owners(doc);
  const owner = list.find(o => o.kind === selected.kind && o.row.id === selected.id);
  if (!owner) return '';
  const binding = owner.row.selectionBehavior;
  const options = list.map(o => {
    const {id,label,name} = o.row;
    const title = (o.kind === 'node' ? 'Node ' : 'Flow ') + id + ' ' + (name || label || '');
    return `<option value="${esc(o.kind+':'+id)}" ${o === owner ? 'selected' : o.row.selectionBehavior ? 'disabled' : ''}>${esc(title)}</option>`;
  }).join('');
  return `<fieldset><legend>Selection Behavior</legend>
    <div class="row"><label>Reference</label><input data-selection="reference" value="${esc(binding?.reference ?? '')}"></div>
    <div class="row"><label>Behavior ID</label><input data-selection="id" placeholder="留空自動產生" value="${esc(binding?.id ?? '')}"></div>
    <div class="row"><label>綁定至</label><select data-selection="owner">${options}</select></div>
    <div class="btn-row"><button data-cmd="bind-selection">套用</button>
    <button data-cmd="clear-selection" ${binding ? '' : 'disabled'}>解除綁定</button></div></fieldset>`;
}

function update(doc:Document, selected:Selected, target:string, binding?:SelectionBehavior) {
  const list = owners(doc);
  const source = list.find(o => o.kind === selected.kind && o.row.id === selected.id);
  const destination = binding ? list.find(o => o.kind+':'+o.row.id === target) : source;
  if (!source || !destination || (source !== destination && destination.row.selectionBehavior))
    throw Error('請選擇尚未綁定的物件節點或物件流。');
  validateSelectionBehavior(binding,true);
  delete source.row.selectionBehavior;
  if (binding) destination.row.selectionBehavior = {...binding};
  return (source === destination ? [source] : [source,destination]).filter(o => o.kind === 'edge').map(o =>
    ({type:'object-selection',edgeId:o.row.id,binding:o.row.selectionBehavior}));
}

export const selectionBehavior = {fields,update};
