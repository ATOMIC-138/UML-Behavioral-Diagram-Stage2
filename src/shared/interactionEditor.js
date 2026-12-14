import { getInteractionCatalog, interactionDraft, INTERACTION_FIELDS } from './interactions.js';

/** Same semantic editor used in the React inspector, sequence modal and legacy Activity inspector. */
export function mountInteractionEditor(host, { kind, element, onLink, onApplyName, catalog = getInteractionCatalog() }) {
  const doc = host.ownerDocument;
  const panel = doc.createElement('details');
  panel.className = 'shared-interaction-editor';
  const summary = doc.createElement('summary');
  summary.textContent = 'Shared interaction / 共用互動';
  panel.append(summary);
  const hint = doc.createElement('p');
  hint.textContent = 'Common definition is shared by reference. Native labels, endpoints, triggers and rendering remain diagram-specific. Edit them using the existing controls.';
  panel.append(hint);
  const status = doc.createElement('p');
  status.setAttribute('role', 'status');
  let linked = element.sharedInteractionId || '';
  let loaded;
  const select = doc.createElement('select');
  select.setAttribute('aria-label', 'Shared interaction definition');
  const inputs = new Map();
  const field = (title, control) => {
    const label = doc.createElement('label');
    label.append(doc.createTextNode(title), control);
    panel.append(label);
  };
  field('Definition', select);
  for (const [key, title] of INTERACTION_FIELDS) {
    const input = doc.createElement('input');
    input.type = 'text';
    inputs.set(key, input);
    field(title, input);
  }
  function refreshOptions(selected = select.value) {
    const options = [['', '(New definition)'], ...catalog.list().map(item => [item.id, `${item.name} (${item.id})`])];
    if (selected && !options.some(([id]) => id === selected)) options.push([selected, `Missing definition: ${selected}`]);
    select.replaceChildren(...options.map(([id, name]) => { const opt = doc.createElement('option'); opt.value = id; opt.textContent = name; return opt; }));
    select.value = selected;
  }
  function load(id) {
    refreshOptions(id);
    loaded = catalog.get(id);
    const fields = loaded || interactionDraft(kind, element);
    for (const [key, input] of inputs) input.value = fields[key] || '';
    status.textContent = catalog.getError() || (linked ? `Linked: ${linked}${catalog.get(linked) ? '' : ' (definition missing; import catalog)'}` : 'Not linked');
  }
  function values() { return Object.fromEntries([...inputs].map(([key, input]) => [key, input.value])); }
  function action(name, fn) {
    const btn = doc.createElement('button');
    btn.type = 'button'; btn.textContent = name;
    btn.addEventListener('click', event => {
      event.preventDefault();
      try { fn(); } catch (error) { status.textContent = error.message; }
    });
    panel.append(btn);
  }
  select.addEventListener('focus', () => refreshOptions());
  select.addEventListener('change', () => load(select.value));
  action('Create & link', () => { const id = catalog.create(values()); linked = id; onLink(id); load(id); });
  action('Link selected', () => {
    const id = select.value;
    if (!catalog.get(id)) throw new Error('Select an existing definition first');
    linked = id; onLink(id); load(id);
  });
  action('Update shared definition', () => {
    if (!loaded) throw new Error('Select an existing definition first');
    catalog.update(loaded.id, values(), loaded); load(loaded.id);
    status.textContent = 'Definition updated for all linked elements.';
  });
  if (onApplyName) action('Copy shared name to native label', () => {
    const definition = catalog.get(linked);
    if (!definition) throw new Error('Link a definition first');
    onApplyName(definition.name);
    status.textContent = 'Native label updated; native rendering rules still apply.';
  });
  action('Unlink', () => { linked = ''; onLink(undefined); load(''); });
  action('Reload definition', () => load(linked || select.value));
  action('Export catalog JSON', () => {
    const url = URL.createObjectURL(new Blob([catalog.exportJson()], { type: 'application/json' }));
    const a = doc.createElement('a'); a.href = url; a.download = 'shared-interactions.json'; a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });
  const file = doc.createElement('input'); file.type = 'file'; file.accept = '.json,application/json';
  file.addEventListener('change', async () => {
    try { if (file.files?.[0]) { catalog.importJson(await file.files[0].text()); load(linked); status.textContent = 'Catalog imported.'; } }
    catch (error) { status.textContent = error.message; }
    finally { file.value = ''; }
  });
  field('Import catalog JSON', file);
  panel.append(status);
  host.append(panel);
  load(linked);
  return () => panel.remove();
}
