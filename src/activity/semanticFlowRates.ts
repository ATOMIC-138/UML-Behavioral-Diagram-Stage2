/** Occurrence-local properties, also usable by future activity parameters. */
export interface RateProperties {
  rateKind?: 'continuous' | 'discrete';
  rate?: string;
  units?: string;
}
export interface FlowProperties extends RateProperties {
  streaming?: boolean;
}

export function validFlow(p: Record<string, unknown>) {
  if (p.streaming !== undefined && typeof p.streaming !== 'boolean') return false;
  if (p.rateKind === undefined) return p.rate === undefined && p.units === undefined;
  return (p.rateKind === 'continuous' || p.rateKind === 'discrete') &&
    [p.rate, p.units].every(v => v === undefined || typeof v === 'string');
}

export function flowProperties(p: Record<string, unknown>): FlowProperties {
  if (!validFlow(p)) throw Error('Invalid flow properties');
  const { streaming, rateKind, rate, units } = p as FlowProperties;
  return {
    ...(streaming !== undefined && { streaming }),
    ...(rateKind && { rateKind }),
    ...(rate !== undefined && { rate }),
    ...(units !== undefined && { units }),
  };
}
