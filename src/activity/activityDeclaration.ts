/** Versioned interchange for Activity declarations, separate from drawing geometry. */
export interface ActivityParameter {
  id: string;
  name: string;
  direction: 'in' | 'out' | 'inout' | 'return';
  typeId: string;
  streaming?: boolean;
}

export interface ActivityDeclaration {
  version: 1;
  id: string;
  name: string;
  parameters: ActivityParameter[];
}

// v2 layouts written before the declaration schema did not have a version.
export type StoredActivity = Omit<ActivityDeclaration,'version'> & {version?: 1};
const text = (v: unknown) => typeof v === 'string' && v.trim().length > 0;

export function parameterIndex(activity: StoredActivity) {
  if (!activity || (activity.version !== undefined && activity.version !== 1) ||
      !text(activity.id) || !text(activity.name) || !Array.isArray(activity.parameters))
    throw Error('Invalid activity declaration');
  const byId = new Map<string,ActivityParameter>();
  for (const p of activity.parameters) {
    if (!p || !text(p.id) || !text(p.typeId) || !text(p.name) || byId.has(p.id) ||
        (p.streaming !== undefined && typeof p.streaming !== 'boolean') ||
        !['in','out','inout','return'].includes(p.direction))
      throw Error('Invalid or duplicate activity parameter');
    byId.set(p.id,p);
  }
  return byId;
}

export function readActivityDeclaration(raw: unknown): ActivityDeclaration {
  const activity = raw as ActivityDeclaration;
  if (activity?.version !== 1) throw Error('Expected Activity declaration version 1');
  parameterIndex(activity);
  return structuredClone(activity);
}

// A declaration alone produces one typed boundary node per parameter.
// An explicit overlay can project a subset, with its own stable node and edge IDs.
export function declaredBindings(declaration: unknown, overlay: unknown) {
  const activity = readActivityDeclaration(declaration);
  if (overlay === undefined) return {
    activity,
    nodes: activity.parameters.map(p => ({ id: 'parameter.' + p.id, type:'object', parameterId:p.id })),
    edges: [],
  };
  if (!overlay || typeof overlay !== 'object' || 'activity' in overlay)
    throw Error('Use one activity declaration source');
  return {...overlay,activity};
}
