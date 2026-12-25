import { readLibrary } from '../../shared/libraries/model';
import { writeDefinition } from '../../shared/interaction/adapters';

// Use the official IUT site, not the usage row or a generated ordinal, as event identity.
// A usage can own multiple sites. Stale offsets are rejected instead of rebound by position.
export function prepareLibraryProjection(model, algebra) {
  if (!model.processId) return null;
  const library = readLibrary(model.library);
  const process = library.processes.find(row => row.id === model.processId);
  if (!process || process.expression !== algebra) throw new Error('PA does not match the selected Process Library record.');
  const sites = library.usages.flatMap(usage => usage.sites.filter(site => site.processId === process.id)
    .map(site => ({ usage, site })));
  const anchors = new Map();
  for (const entry of sites) {
    const { site } = entry;
    if (!Number.isInteger(site.start) || !Number.isInteger(site.end) || site.start >= site.end ||
        algebra.slice(site.start, site.end) !== site.token) throw new Error('Stale IUT anchor: ' + site.id);
    const key = JSON.stringify([site.start, site.end]);
    if (anchors.has(key)) throw new Error('Ambiguous IUT source anchor.');
    anchors.set(key, entry);
  }
  const interactions = { ...model.interactions };
  const used = new Set();
  return {
    interactions,
    link: { libraryId: library.libraryId, processId: process.id },
    resolve(node) {
      const entry = anchors.get(JSON.stringify(node.span));
      if (!entry || entry.site.token !== node.id || used.has(entry.site.id)) {
        throw new Error('Missing explicit IUT site for ' + node.id);
      }
      const { site, usage } = entry;
      const behavior = library.interactions.find(row => row.id === usage.interactionId);
      if (!behavior) throw new Error('Missing Interaction Library record: ' + usage.interactionId);
      const condition = library.conditions.find(row => row.id === usage.conditionId);
      if (usage.conditionId && !condition) throw new Error('Missing Condition Library record: ' + usage.conditionId);
      const bindings = site.bindings ?? {};
      const cleanBindings = Object.fromEntries(
        Object.entries(bindings).map(([k, v]) => [
          k,
          v === null && k !== 'caller' && k !== 'callee' ? undefined : v,
        ]),
      );
      const def = { ...behavior, ...cleanBindings, id: behavior.id, guard: condition?.guard ?? undefined,
        pre: usage.wrapper?.pre, post: usage.wrapper?.post };
      // Store the definition independently of the usage's bindings and condition.
      interactions[behavior.id] = { ...interactions[behavior.id], ...writeDefinition(behavior, 'sd') };
      const message = writeDefinition(def, 'sd');
      // Actual arguments/results belong to the site, not the shared signature.
      if (message.type === 'signal') {
        if (bindings.arguments === null) {
          delete message.payload;
          delete message.arguments;
        } else if (bindings.arguments !== undefined) {
          message.payload = structuredClone(bindings.arguments);
          delete message.arguments;
        }
      } else if (bindings.arguments === null) {
        delete message.arguments;
      } else if (bindings.arguments !== undefined) {
        message.arguments = structuredClone(bindings.arguments);
      }
      if (bindings.returnValue === null) delete message.returnValue;
      else if (bindings.returnValue !== undefined) message.returnValue = bindings.returnValue;
      used.add(site.id);
      return { id: site.id, interaction: behavior.id, message, site, usage };
    },
    reference(node) {
      const binding = process.references.find(ref => ref.start === node.span?.[0] && ref.end === node.span?.[1] && ref.token === node.name);
      if (!binding) throw new Error('Missing explicit Process Library ref binding for ' + node.name);
      return binding;
    },
    finish() {
      if (used.size !== sites.length) throw new Error('IUT contains unmatched source sites.');
    }
  };
}
