export interface TransformationBehavior {
  reference: string;
  sourceType: string;
  resultType: string;
}

export function validTransformation(value: unknown): value is TransformationBehavior | undefined {
  if (value === undefined) return true;
  return hasTransformationFields(value, 'reference');
}

type Row = Record<string, unknown>;
const record = (value: unknown): value is Row => !!value && typeof value === 'object' && !Array.isArray(value);

function hasTransformationFields<K extends 'reference' | 'behaviorId'>(value: unknown, id: K):
  value is Record<K | 'sourceType' | 'resultType', string> {
  return record(value) && Object.keys(value).length === 3 && [id, 'sourceType', 'resultType'].every(key =>
    Object.hasOwn(value, key) && typeof value[key] === 'string' && !!value[key].trim());
}

export function readTransformation(edge: Row): TransformationBehavior | undefined {
  const { transformationBehavior: binding, transformation: legacy } = edge;
  if (!validTransformation(binding)) throw Error('Enter a transformation reference and both types.');
  if (legacy === undefined) return binding;
  if (!hasTransformationFields(legacy, 'behaviorId')) throw Error('Invalid legacy object flow transformation.');
  const migrated = { reference: legacy.behaviorId, sourceType: legacy.sourceType, resultType: legacy.resultType };
  if (binding && (binding.reference !== migrated.reference || binding.sourceType !== migrated.sourceType ||
      binding.resultType !== migrated.resultType)) throw Error('Conflicting transformation bindings on one object flow.');
  return binding ?? migrated;
}

export function normalizeTransformationEdge<T extends Row>(edge: T): T {
  const binding = readTransformation(edge);
  if (binding && edge.kind !== 'object') throw Error('A transformation requires an object flow.');
  if (!Object.hasOwn(edge, 'transformation')) return edge;
  const normalized = { ...edge, transformationBehavior: binding };
  delete normalized.transformation;
  return normalized;
}

function normalizeEdges(input: Row): Row {
  const previous = input.edges;
  if (!Array.isArray(previous)) return input;
  const edges = previous.map(edge => record(edge) ? normalizeTransformationEdge(edge) : edge);
  return edges.some((edge, index) => edge !== previous[index]) ? { ...input, edges } : input;
}

/** Read Developer C's saved layout and matching semantic records into the canonical edge shape. */
export function normalizeTransformationSnapshot<T extends Row>(input: T): T {
  let result = normalizeEdges(input);
  for (const [payloadKey, graphKey] of [['activityData', 'graph'], ['activitySemantic', 'document']]) {
    const payload = result[payloadKey];
    if (!record(payload) || !record(payload[graphKey])) continue;
    const graph = normalizeEdges(payload[graphKey]);
    if (graph !== payload[graphKey]) result = { ...result, [payloadKey]: { ...payload, [graphKey]: graph } };
  }
  return result as T;
}
