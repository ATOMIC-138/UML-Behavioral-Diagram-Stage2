/**
 * Group L transition-label model (shibawei0115/dynamic-sequence-diagrams, branch
 * feat/merged-transition-label @ d92c82c). Kept in its own module so the shared
 * graph types only need `extends TransitionLabelFields`.
 */
export type BehaviorRepresentationKind = 'name' | 'signature' | 'paRef' | 'paExpression';

export interface InteractionCondition {
  triggers: string[];
  localGuard?: string;
  inheritedGuards?: string[];
  inheritedSources?: string[];
}

export interface InteractionWrapper {
  precode?: string;
  postcode?: string;
}

export interface InteractionBehavior {
  name?: string;
  smdName?: string;
  signature?: string;
  paRef?: string;
  paExpression?: string;
  attributes?: Record<string, unknown>;
}

/** Structured transition interaction (condition / wrapper / behavior). */
export interface AugmentedInteraction {
  condition: InteractionCondition;
  wrapper: InteractionWrapper;
  behavior: InteractionBehavior;
}

export interface LabelStyle {
  fontFamily?: string;
  fontSize?: number;
  fontWeight?: 'normal' | 'bold';
  textAlign?: 'left' | 'center' | 'right';
  boxWidth?: number;
  manualBreaks?: boolean;
}

/** Label position along the edge: `t` = normalized arc length, `normalOffset` = perpendicular distance. */
export interface LabelAnchor {
  t: number;
  normalOffset: number;
}

/** Where a manual line break goes (Group L standalone label page). */
export type LabelLineBreak = 'afterCondition' | 'afterPre' | 'afterBehavior';

/** Optional Group L label fields carried by transitions (all optional, so Stage 1/2 files stay valid). */
export interface TransitionLabelFields {
  interaction?: AugmentedInteraction;
  labelDisplayMode?: BehaviorRepresentationKind;
  labelStyle?: LabelStyle;
  labelAnchor?: LabelAnchor;
  /** When set, actions share a line joined by " ; " and break only where listed. */
  labelLineBreaks?: LabelLineBreak[];
}
