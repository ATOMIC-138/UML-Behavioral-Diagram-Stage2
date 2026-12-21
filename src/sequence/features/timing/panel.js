import { selectedTarget, resolve } from "../../contracts/foundation.js";
import { kinds, isConstraint, isDuration, timings, saveTiming, deleteTiming } from "./index.js";

export function mountTimingPanel(host, diagram, editor) {
  const form = document.createElement("form");
  host.append(form);
  form.innerHTML = `
    <label>Timing <select name="selection"></select></label>
    <label>Kind <select name="kind"></select></label>
    <label>Event / start <select name="start" required></select></label>
    <label>Finish <select name="finish"></select></label>
    <label>Name <input name="title"></label>
    <label>Expression <input name="expression"></label>
    <label>Lower <input name="lower"></label>
    <label>Upper <input name="upper"></label>
    <label>Unit <input name="unit"></label>
    <label>Observation <select name="observation"></select></label>
    <button>Save</button> <button type="button">Delete</button>
    <output role="status"></output>`;
  const fields = form.elements;
  const remove = form.querySelector('[type="button"]');
  const status = form.querySelector("output");
  let current, snapshot;
  const signature = model => JSON.stringify([model.messages.map(m => [m.id, m.interaction]), timings(model)]);
  for (const kind of kinds) fields.kind.add(new Option(kind, kind));

  function show(target) {
    const model = editor.getModel();
    snapshot = signature(model);
    const records = timings(model);
    current = records.find(r => r.kind === target?.kind && r.id === target.id);
    const kind = current?.kind ?? fields.kind.value;
    fields.kind.value = kind;
    fields.kind.disabled = !!current;
    remove.disabled = !current;
    fields.selection.replaceChildren(new Option("+ New", ""));
    fields.observation.replaceChildren(new Option("—", ""));
    for (const r of records) {
      const key = JSON.stringify({ kind: r.kind, id: r.id });
      fields.selection.add(new Option(r.kind + " · " + (r.name || r.id), key, false, r === current));
      if (r.kind === kind.replace("Constraint", "Observation")) {
        fields.observation.add(new Option(r.name + " · " + r.id, key, false, current?.observation?.id === r.id));
      }
    }
    for (const [i, select] of [fields.start, fields.finish].entries()) {
      select.replaceChildren(new Option("Choose event", ""));
      for (const { id, interaction } of model.messages) {
        for (const end of ["send", "receive"]) {
          const t = { kind: "message", id, end };
          if (!resolve(model, t)) continue;
          const old = current?.targets[i];
          select.add(new Option([interaction, id, end].join(" · "), JSON.stringify(t),
            false, old?.id === id && old.end === end));
        }
      }
    }
    fields.finish.parentElement.hidden = !isDuration(kind);
    fields.title.parentElement.hidden = isConstraint(kind);
    fields.title.value = current?.name ?? "";
    for (const key of ["expression", "lower", "upper", "unit", "observation"]) {
      fields[key].parentElement.hidden = !isConstraint(kind);
      if (key !== "observation") fields[key].value = current?.[key] ?? "";
    }
    status.value = "";
  }
  fields.selection.onchange = () => show(JSON.parse(fields.selection.value || "null"));
  fields.kind.onchange = () => show();
  form.onsubmit = event => {
    event.preventDefault();
    const kind = fields.kind.value;
    const record = { ...current, kind, targets: [JSON.parse(fields.start.value)] };
    if (isDuration(kind)) record.targets.push(JSON.parse(fields.finish.value || "null"));
    if (isConstraint(kind)) {
      for (const key of ["expression", "lower", "upper", "unit"]) {
        const value = fields[key].value.trim();
        if (!value) delete record[key];
        else if (String(record[key]) !== value || record[key] === undefined) record[key] = value;
      }
      if (fields.observation.value) record.observation = JSON.parse(fields.observation.value);
      else delete record.observation;
    } else record.name = fields.title.value.trim();
    const id = saveTiming(editor, record);
    if (id) show({ kind, id });
    status.value = id ? "Saved" : "Check events, name, unit and limits.";
  };
  remove.onclick = () => {
    if (current && deleteTiming(editor, current)) show();
    else status.value = "Check references before deleting.";
  };
  function select(event) {
    if (event.target.closest?.(".dsd-nested-interaction")) return;
    const target = selectedTarget(event.target, editor.getModel());
    if (target && kinds.includes(target.kind)) show(target);
  }
  diagram.addEventListener("click", select);
  show();
  const detach = () => {
    diagram.removeEventListener("click", select);
    form.remove();
  };
  detach.refresh = () => {
    if (snapshot !== signature(editor.getModel())) show(current);
  };
  return detach;
}
