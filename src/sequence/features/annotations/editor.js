import { geometryKey, resolve, selectedTarget } from "../../contracts/foundation.js";
import { identity, kinds, records, removeAnnotation, setAnnotation } from "./model.js";
import { annotationBoxes, reserveRow } from "./layout.js";

const names = ["State invariant", "Continuation", "General constraint", "Note"];
const display = t => [t.kind, t.id, t.end].filter(Boolean).join(" · ");
function choices(model) {
  const result = [];
  for (const [kind, rows] of Object.entries({ lifeline: model.lifelines, message: model.messages,
    ref: model.references, frame: model.fragments, execution: model.activations, annotation: model.notes })) {
    for (const { id } of rows ?? []) {
      if (!id) continue;
      result.push({ kind, id });
      const ends = kind === "message" ? ["send", "receive"] : kind === "execution" ? ["start", "finish"] : [];
      for (const end of ends) if (resolve(model, { kind, id, end })) result.push({ kind, id, end });
    }
  }
  for (const r of records(model)) {
    if (r.kind !== "noteAttachment" && r.kind !== "participantBinding") result.push(identity(r));
  }
  return result;
}

export function openAnnotation(editor, original = undefined) {
  if (!editor) return;
  const model = editor.getModel();
  if (model.navigationContext) return;
  const dialog = document.createElement("dialog");
  dialog.style.cssText = "margin:auto;border:1px solid #64748b;border-radius:10px;padding:20px;width:390px;max-width:92vw";
  const form = document.createElement("form");
  form.style.cssText = "display:grid;gap:12px;font:14px system-ui;color:#172554";
  dialog.append(form);
  document.body.append(dialog);
  dialog.onclose = () => dialog.remove();
  dialog.onkeydown = e => e.stopPropagation();
  const all = choices(model);
  const targets = original?.targets ?? [];
  function show(kind) {
    form.replaceChildren();
    function field(name, control) {
      const label = document.createElement("label");
      label.textContent = name;
      control.style.cssText = "display:block;margin-top:4px;width:100%;padding:6px;box-sizing:border-box";
      label.append(control);
      form.append(label);
      return control;
    }
    function select(name, list, selected, multiple = false) {
      const input = field(name, document.createElement("select"));
      input.multiple = multiple;
      for (const [value, text] of list) {
        input.add(new Option(text, value, false, selected.includes(value)));
      }
      return input;
    }
    function text(name, value, required = true, multiline = false) {
      const input = field(name, document.createElement(multiline ? "textarea" : "input"));
      input.value = value ?? "";
      input.required = required;
      return input;
    }
    const type = select("Notation", kinds.map((k, i) => [k, names[i]]), [kind]);
    type.disabled = Boolean(original);
    type.onchange = () => show(type.value);
    const continuation = kind === "continuation";
    const inline = continuation || kind === "stateInvariant";
    const constraint = kind === "constraint";
    const value = inline ? text(continuation ? "Name" : "Condition", original?.name ?? original?.condition)
      : text(constraint ? "Expression" : "Note text", constraint ? original?.expression : original?.text, true, !constraint);
    const label = constraint && text("Display text (optional)", original?.text, false);
    const options = list => list.map(t => [JSON.stringify(t), display(t)]);
    const scope = select("Scope", [["", "Diagram"], ...options(all.filter(t => ["operand", "frame"].includes(t.kind)))],
      [original?.scope ? JSON.stringify(original.scope) : ""]);
    const selection = select(inline ? "Covered lifelines" : "Attach to (Ctrl / Cmd for multiple)",
      options(all.filter(t => inline ? t.kind === "lifeline" : !original || geometryKey(t) !== geometryKey(identity(original)))),
      targets.map(t => JSON.stringify(identityWithEnd(t))), continuation || !inline);
    const event = inline && select("Event", [["", "Start of scope"], ...options(all.filter(t => t.kind === "message" && t.end))],
      targets.filter(t => t.end).map(t => JSON.stringify(identityWithEnd(t))));
    const position = inline && select("Position", [["before", "Before"], ["after", "After"]], [original?.position]);
    const pair = continuation && select("Match continuation", [["", "Unpaired"], ...records(model)
      .filter(r => r.kind === kind && r.id !== original?.id && (!r.pairId || r.pairId === original?.id))
      .map(r => [r.id, r.name + " · " + r.id])], [original?.pairId]);
    const error = document.createElement("div");
    error.setAttribute("role", "alert");
    error.style.color = "#b91c1c";
    const actions = document.createElement("div");
    actions.style.cssText = "display:flex;gap:10px;justify-content:flex-end";
    form.append(error, actions);
    function button(title, click) {
      const b = document.createElement("button");
      b.type = click ? "button" : "submit";
      b.textContent = title;
      b.onclick = click;
      actions.append(b);
    }
    function submit(change) {
      let detail;
      if (editor.editFeature(draft => {
        try { change(draft); } catch (e) { detail = e.message; throw e; }
      })) dialog.close();
      else error.textContent = detail || "Check targets and scope, then try again.";
    }
    if (original) button("Delete", () => submit(draft => removeAnnotation(draft, original)));
    button("Cancel", () => dialog.close());
    button("Apply");
    form.onsubmit = e => {
      e.preventDefault();
      const item = { kind, id: original?.id, targets: Array.from(selection.selectedOptions, o => JSON.parse(o.value)) };
      if (scope.value) item.scope = JSON.parse(scope.value);
      if (inline) {
        if (event.value) item.targets.push(JSON.parse(event.value));
        item.position = position.value;
        item[continuation ? "name" : "condition"] = value.value;
        if (pair && pair.value) item.pairId = pair.value;
      } else if (constraint) {
        item.expression = value.value;
        item.text = label.value;
      } else item.text = value.value;
      submit(draft => {
        const key = setAnnotation(draft, item);
        if (inline && (!original || event.value !== (JSON.stringify(original.targets.find(t => t.end)) ?? "") ||
          original.position !== item.position || JSON.stringify(original.scope) !== JSON.stringify(item.scope))) {
          reserveRow(draft, item);
        }
        if (kind === "noteAttachment") Object.assign(resolve(draft, key).record, annotationBoxes(draft).get(geometryKey(key)));
      });
    };
  }
  show(original?.kind ?? "noteAttachment");
  dialog.showModal();
}

function identityWithEnd({ kind, id, end }) {
  return { kind, id, end };
}

export function attachAnnotations(host, editor) {
  function handle(e) {
    if (!editor || e.target.closest(".dsd-nested-interaction")) return;
    const group = e.target.closest("[data-notation], .dsd-note");
    if (!group) return;
    const model = editor.getModel();
    const target = selectedTarget(group, model) ?? { kind: "annotation", id: group.getAttribute("data-id") };
    if (group.hasAttribute("data-notation") && !group.hasAttribute("data-afo-target")) return;
    const item = records(model).find(r => kinds.includes(r.kind) && geometryKey(identity(r)) === geometryKey(target));
    const legacy = target.kind === "annotation" && resolve(model, target)?.record;
    if (item || legacy) openAnnotation(editor, item ?? { kind: "noteAttachment", id: target.id,
      text: legacy.text, targets: legacy.targetLifeline ? [{ kind: "lifeline", id: legacy.targetLifeline }] : [],
      ...(legacy.parentFragmentId ? { scope: { kind: "frame", id: legacy.parentFragmentId } } : {}) });
  }
  host?.addEventListener("dblclick", handle);
  return () => host?.removeEventListener("dblclick", handle);
}
