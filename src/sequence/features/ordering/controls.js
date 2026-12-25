import { resolve, selectedTarget } from "../../contracts/foundation.js";
import { owned, put, remove } from "./index.js";

// The same controls can be attached to a standalone or inline mountEditor handle.
export function attachOrdering(host, editor) {
  const doc = host.ownerDocument;
  const bar = doc.createElement("div");
  bar.dataset.afoOrderingBar = "true";
  bar.style.cssText = "position:absolute;right:12px;top:12px;z-index:4;background:white;color:#172538;padding:5px;border:1px solid #acb7c4;border-radius:6px";
  const dialog = doc.createElement("dialog");
  dialog.style.cssText = "border:1px solid #acb7c4;border-radius:10px;min-width:300px;color:#172538;background:white";
  bar.append(dialog);
  host.append(bar);

  function button(parent, label, action) {
    const button = doc.createElement("button");
    button.type = "button";
    button.textContent = label;
    button.onclick = action;
    parent.append(button);
  }
  function open(kind, existing) {
    const model = editor.getModel();
    const gate = kind === "gate";
    const records = model.meta?.afo?.records ?? [];
    const heading = doc.createElement("h3");
    heading.textContent = (existing ? "Edit " : "Add ") + (gate ? "gate" : "GeneralOrdering");
    dialog.replaceChildren(heading);
    function field(name, input) {
      const label = doc.createElement("label");
      label.style.cssText = "display:grid;gap:4px;margin:12px 0";
      label.append(name, input);
      dialog.append(label);
      return input;
    }
    function select(name, choices, value) {
      const el = field(name, doc.createElement("select"));
      for (const [label, key] of choices) el.add(new Option(label, JSON.stringify(key)));
      if (value != null) el.value = JSON.stringify(value);
      return () => el.value ? JSON.parse(el.value) : null;
    }
    const events = [];
    function ends(items, type, names) {
      for (const { id, interaction } of items) {
        if (!id) continue;
        for (const end of names) {
          const t = { kind: type, id, end };
          if (resolve(model, t)) events.push([(interaction || type) + " · " + id + " · " + end, t]);
        }
      }
    }
    ends(model.messages, "message", ["send", "receive"]);
    if (!gate) ends(model.activations ?? [], "execution", ["start", "finish"]);
    const choices = (items, type) => items.map(({ id }) => [type + " · " + id, { kind: type, id }]);
    if (!gate) events.push(...choices(records.filter(r => r.kind === "occurrence"), "occurrence"));
    const first = select(gate ? "Message end" : "Before", events, existing?.targets[0]);
    const definitions = Object.values(model.interactionDefinitions ?? {});
    const second = gate ? select("Match formal gate", [["Unpaired", null],
      ...records.filter(r => r.kind === "gate" && r.role === "formal" && r.id !== existing?.id)
        .map(r => [(r.name || "formal") + " · " + r.id, { kind: "gate", id: r.id }]),
      ...definitions.flatMap(({ diagramId, meta }) => (meta?.afo?.records ?? [])
        .filter(r => r.kind === "gate" && r.role === "formal")
        .map(r => [diagramId + " · " + (r.name || r.id), { diagramId, id: r.id }]))
    ], existing?.formal ?? existing?.targets[1])
      : select("After", events, existing?.targets[1] ?? events.at(-1)?.[1]);
    const scope = select("Scope", [["Interaction", null], ...choices(model.fragments ?? [], "frame"),
      ...choices(records.filter(r => r.kind === "operand"), "operand"),
      ...(gate ? choices(model.references ?? [], "ref") : [])], existing?.scope);
    const options = names => names.map(name => [name, name]);
    const role = gate && select("Role", options(["formal", "actual"]), existing?.role);
    const side = gate && select("Side", options(["left", "right", "top", "bottom"]), existing?.side);
    const name = gate && field("Gate name", doc.createElement("input"));
    if (gate) name.value = existing?.name ?? "";
    const error = doc.createElement("p");
    error.setAttribute("role", "alert");
    dialog.append(error);
    function apply(change) {
      if (editor.editFeature(change)) dialog.close();
      else error.textContent = host.querySelector(".dsd-hierarchy-diagnostic")?.textContent || "Edit rejected";
    }
    button(dialog, "Apply", () => {
      const record = { ...existing, kind, targets: [first()].filter(Boolean) };
      delete record.formal;
      if (second()?.diagramId) record.formal = second();
      else if (second()) record.targets.push(second());
      if (scope()) record.scope = scope();
      else delete record.scope;
      if (gate) Object.assign(record, { role: role(), side: side(), name: name.value.trim() });
      apply(put(record));
    });
    if (existing) button(dialog, "Delete", () => apply(remove(existing)));
    button(dialog, "Cancel", () => dialog.close());
    dialog.showModal();
  }
  button(bar, "+ Ordering", () => open("ordering"));
  button(bar, "+ Gate", () => open("gate"));
  function select(event) {
    if (event.target.closest?.(".dsd-nested-interaction")) return;
    if (!event.target.closest?.("[data-afo-target]")) return;
    const model = editor.getModel();
    const target = selectedTarget(event.target, model);
    if (target && owned(target)) open(target.kind, resolve(model, target).record);
  }
  host.addEventListener("click", select);
  return () => {
    host.removeEventListener("click", select);
    bar.remove();
  };
}
