import { selectedTarget } from "../../contracts/foundation.js";
import { addExecution, reconnect, removeExecution, spans } from "./model.js";

// One controller per mounted editor. The toolbar lives outside the SVG so that
// it survives editor redraws and is never serialized into the diagram.
export function bindControls(container, toolbar, editor, onSelect = () => {}) {
  const panel = toolbar.ownerDocument.createElement("div");
  panel.innerHTML = `
    <button type="button" data-action="add">新增執行區間</button>
    <button type="button" data-action="start">重接起點</button>
    <button type="button" data-action="finish">重接終點</button>
    <button type="button" data-action="remove">刪除執行區間</button>
    <button type="button" data-action="cancel">取消</button>
    <output aria-live="polite"></output>`;
  toolbar.appendChild(panel);
  const output = panel.querySelector("output");
  let selected, mode, first;
  function reset(message = "請選取執行條或新增區間") {
    selected = mode = first = undefined;
    output.textContent = message;
    for (const button of panel.querySelectorAll("button"))
      button.disabled = !["add", "cancel"].includes(button.dataset.action);
  }
  reset();
  function apply(change) {
    if (editor.editFeature(change)) reset("已更新執行區間");
    else output.textContent = "未更新，請檢查生命線、事件順序與相依項目";
  }
  panel.onclick = event => {
    const action = event.target.dataset.action;
    if (!action) return;
    if (action === "cancel") return reset();
    if (action === "remove") return apply(draft => removeExecution(draft, selected));
    if (action === "add") {
      reset();
      // Legacy diagrams acquire the contract only on an explicit edit.
      if (!editor.getModel().meta?.afo && !editor.editFeature(m => {
        m.meta ??= {};
        m.meta.afo = { version: 1, records: [] };
      })) return;
    }
    mode = action;
    output.textContent = mode === "finish" ? "請選取終點事件" : "請選取起點事件";
  };
  function pick(event) {
    if (event.target.closest?.(".dsd-nested-interaction")) return;
    const model = editor.getModel();
    const target = selectedTarget(event.target, model);
    if (!target || !["message", "execution"].includes(target.kind)) return;
    if (target.kind === "message" && !["send", "receive"].includes(target.end)) return;
    event.stopPropagation();
    event.preventDefault();
    onSelect(target);
    if (target.kind === "execution") {
      if (!spans(model).some(r => r.id === target.id)) return;
      reset();
      selected = target.id;
      for (const button of panel.querySelectorAll("button")) button.disabled = false;
      output.textContent = selected + " " + (target.end ?? "");
    } else if (mode === "add" && !first) {
      first = target;
      output.textContent = "請選取同一生命線的終點事件";
    } else if (mode === "add") {
      apply(draft => addExecution(draft, first, target));
    } else if (mode) {
      apply(draft => reconnect(draft, selected, mode, target));
    } else {
      output.textContent = target.id + " " + target.end;
    }
  }
  container.addEventListener("mousedown", pick, true);
  return () => {
    container.removeEventListener("mousedown", pick, true);
    panel.remove();
  };
}
