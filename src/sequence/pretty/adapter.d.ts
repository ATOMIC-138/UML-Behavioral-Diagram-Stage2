import type { SequenceRawDiagram } from '../types';

export declare function prettyToRaw(input: {
  diagramId?: string;
  algebra: string;
  model: Record<string, unknown>;
}, options?: { hierarchy?: boolean }): SequenceRawDiagram;
