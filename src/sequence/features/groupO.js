import { install as ordering, owned } from "./ordering/index.js";
import { install as timing, kinds } from "./timing/index.js";
import { install as annotations } from "./annotations/index.js";
import { records, isAnnotation } from "./annotations/model.js";

export function hasGroupO(model) {
  return records(model).some(r => owned(r) || kinds.includes(r.kind) || isAnnotation(r));
}

let clients = 0;
let dispose;
export function installGroupO() {
  if (!clients) dispose = [ordering(), timing(), annotations()].reverse();
  clients++;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (!--clients) dispose.forEach(stop => stop());
  };
}
