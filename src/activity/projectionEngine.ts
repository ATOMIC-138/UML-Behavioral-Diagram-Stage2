import type { ActivityProjectionEngine } from './semanticIntegration';

export function projectionEngine(): ActivityProjectionEngine {
  const engine = (globalThis as { ActivityUML?: ActivityProjectionEngine }).ActivityUML;
  if (!engine) throw Error('Activity engine has not finished loading.');
  return engine;
}
