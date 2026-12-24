import { installInteractionDefinition } from "./interaction/model";
import { install as hierarchy } from "./hierarchy/index.js";
import { install as occurrences } from "./occurrences/index.js";

// The registry is shared by all mounted SD workspaces.
let clients = 0;
let dispose;
export function installGroupF() {
  if (!clients) dispose = [installInteractionDefinition(), hierarchy(), occurrences()].reverse();
  clients++;
  let active = true;
  return () => {
    if (!active) return;
    active = false;
    if (!--clients) dispose.forEach(stop => stop());
  };
}
