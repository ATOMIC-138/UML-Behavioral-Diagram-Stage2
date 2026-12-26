import { formatProtocolContractLabel, formatTypedEventLabels } from './transitionEvents';
import type { ExternalEdgeInput, TransitionEdge, VisibleEdge } from '../types/graph';
import type { AugmentedInteraction, BehaviorRepresentationKind, LabelAnchor, LabelStyle } from '../types/transitionLabel';

/**
 * Stage 2 integration note: edges may also carry the Stage 2 (Group N) UML fields
 * `triggers` / `guard` / `effect` / `sourceText`. When no structured `interaction`
 * exists yet, those fields seed it so no existing label text is lost.
 */
type Stage2LabelFields = 'triggers' | 'guard' | 'effect' | 'sourceText' | 'labelLineBreaks' | 'triggerEvents' | 'protocolContract' | 'sourceInteractionId';
type EdgeLike =
  | (Pick<TransitionEdge, 'label' | 'interaction' | 'labelDisplayMode'> & Partial<Pick<TransitionEdge, Stage2LabelFields>>)
  | (Pick<VisibleEdge, 'label' | 'interaction' | 'labelDisplayMode'> & Partial<Pick<VisibleEdge, Stage2LabelFields>>);

/** True when the edge uses the Group L label model (and should be drawn by it). */
export function hasAugmentedLabel(
  edge: Pick<TransitionEdge, 'interaction' | 'labelDisplayMode' | 'labelStyle' | 'labelAnchor' | 'labelLineBreaks'>,
): boolean {
  return Boolean(edge.interaction || edge.labelDisplayMode || edge.labelStyle || edge.labelAnchor || edge.labelLineBreaks);
}

/** The edge's interaction, or one derived from Stage 2 triggers/guard/effect, or from the plain label. */
export function resolveInteraction(edge: EdgeLike): AugmentedInteraction {
  if (edge.interaction) return edge.interaction;
  const triggers = (edge.triggers ?? []).map((t) => t.trim()).filter(Boolean);
  const guard = edge.guard?.trim();
  const effect = edge.effect?.trim();
  if (triggers.length > 0 || guard || effect) {
    return {
      condition: { triggers, ...(guard ? { localGuard: guard } : {}) },
      wrapper: {},
      behavior: effect ? { name: effect } : edge.sourceInteractionId && guard && !triggers.length && !edge.triggerEvents?.length && edge.label?.trim() ? { name: edge.label.trim() } : {},
    };
  }
  return createDefaultInteraction(edge.sourceText?.trim() || edge.label);
}

export const DEFAULT_LABEL_STYLE: Required<LabelStyle> = {
  fontFamily: 'system-ui, -apple-system, sans-serif',
  fontSize: 12,
  fontWeight: 'normal',
  textAlign: 'left',
  boxWidth: 220,
  manualBreaks: true,
};

export const DEFAULT_LABEL_ANCHOR: Required<LabelAnchor> = {
  t: 0.5,
  normalOffset: -16,
};

export const MAX_PERPENDICULAR_OFFSET = 90;

export function clampLabelAnchor(anchor: LabelAnchor): Required<LabelAnchor> {
  return {
    t: Math.max(0.05, Math.min(0.95, Number.isFinite(anchor.t) ? anchor.t : DEFAULT_LABEL_ANCHOR.t)),
    normalOffset: Math.max(
      -MAX_PERPENDICULAR_OFFSET,
      Math.min(
        MAX_PERPENDICULAR_OFFSET,
        Number.isFinite(anchor.normalOffset) ? anchor.normalOffset : DEFAULT_LABEL_ANCHOR.normalOffset,
      ),
    ),
  };
}

export function createDefaultInteraction(legacyLabel?: string): AugmentedInteraction {
  const trimmed = legacyLabel?.trim();
  if (!trimmed) {
    return {
      condition: { triggers: [] },
      wrapper: {},
      behavior: {},
    };
  }
  const slashIdx = trimmed.indexOf('/');
  const leftPart = slashIdx >= 0 ? trimmed.slice(0, slashIdx).trim() : trimmed;
  const rightPart = slashIdx >= 0 ? trimmed.slice(slashIdx + 1).trim() : '';

  const bracketMatch = leftPart.match(/^(.*?)\s*\[([^\]]+)\]\s*$/);
  const triggerText = bracketMatch ? bracketMatch[1].trim() : leftPart;
  const guardText = bracketMatch ? bracketMatch[2].trim() : undefined;

  return {
    condition: {
      triggers: triggerText ? triggerText.split(',').map((s) => s.trim()).filter(Boolean) : [],
      localGuard: guardText || undefined,
    },
    wrapper: {},
    behavior: {
      name: rightPart || (!bracketMatch && !slashIdx ? trimmed : undefined),
    },
  };
}

export function getAvailableBehaviorModes(interaction?: AugmentedInteraction): BehaviorRepresentationKind[] {
  const b = interaction?.behavior;
  if (!b) return ['name'];
  const modes: BehaviorRepresentationKind[] = [];
  if (b.smdName?.trim() || b.name?.trim()) modes.push('name');
  if (b.signature?.trim()) modes.push('signature');
  if (b.paRef?.trim()) modes.push('paRef');
  if (b.paExpression?.trim()) modes.push('paExpression');
  return modes.length > 0 ? modes : ['name'];
}

export function getEffectiveBehaviorMode(edge: EdgeLike): BehaviorRepresentationKind {
  const available = getAvailableBehaviorModes(edge.interaction);
  if (edge.labelDisplayMode && available.includes(edge.labelDisplayMode)) {
    return edge.labelDisplayMode;
  }
  return available[0];
}

export function formatBehaviorText(edge: EdgeLike): string {
  const b = edge.interaction?.behavior;
  if (!b) {
    // No structured interaction: the derived one (Stage 2 effect or parsed label) supplies the behavior.
    // (Returning edge.label here, as the Group L original did, printed plain labels twice: "foo / foo".)
    return resolveInteraction(edge).behavior.name?.trim() ?? '';
  }
  const mode = getEffectiveBehaviorMode(edge);

  if (mode === 'name') {
    return (
      b.smdName?.trim() ||
      b.name?.trim() ||
      b.signature?.trim() ||
      b.paRef?.trim() ||
      b.paExpression?.trim() ||
      edge.label?.trim() ||
      ''
    );
  }
  if (mode === 'signature') {
    return b.signature?.trim() || b.smdName?.trim() || b.name?.trim() || b.paRef?.trim() || b.paExpression?.trim() || '';
  }
  if (mode === 'paRef') {
    const ref = b.paRef?.trim();
    if (ref) return ref.startsWith('ref ') ? ref : `ref ${ref}`;
    return b.smdName?.trim() || b.name?.trim() || b.signature?.trim() || b.paExpression?.trim() || '';
  }
  return b.paExpression?.trim() || b.smdName?.trim() || b.name?.trim() || b.signature?.trim() || b.paRef?.trim() || '';
}

export function getEffectiveGuard(interaction?: AugmentedInteraction): string | undefined {
  if (!interaction?.condition) return undefined;
  const parts: string[] = [];
  if (interaction.condition.localGuard?.trim()) {
    parts.push(interaction.condition.localGuard.trim());
  }
  if (interaction.condition.inheritedGuards?.length) {
    for (const g of interaction.condition.inheritedGuards) {
      if (g.trim() && !parts.includes(g.trim())) parts.push(g.trim());
    }
  }
  if (parts.length === 0) return undefined;
  return parts.length === 1 ? parts[0] : parts.map((p) => `(${p})`).join(' && ');
}

export function formatTransitionLabelLines(edge: EdgeLike): string[] {
  // Same rule as Stage 2's formatTransitionLabel: imported original text wins until the transition is
  // edited (Inspector edits and the interaction dialog both remove sourceText).
  const protocolText = formatProtocolContractLabel(edge.protocolContract);
  if (!edge.interaction && edge.sourceText?.trim()) return [...edge.sourceText.split('\n'), ...(protocolText ? [protocolText] : [])];
  const interaction = resolveInteraction(edge);
  const typed = formatTypedEventLabels(edge.triggerEvents);
  const triggers = (typed?.length ? typed : interaction.condition?.triggers ?? []).map((t) => t.trim()).filter(Boolean);
  const guard = getEffectiveGuard(interaction);

  const conditionParts: string[] = [];
  if (triggers.length > 0) conditionParts.push(triggers.join(', '));
  if (guard) conditionParts.push(`[${guard}]`);
  const conditionStr = conditionParts.join(' ');

  const actionLines: string[] = [];
  const precode = interaction.wrapper?.precode?.trim();
  const postcode = interaction.wrapper?.postcode?.trim();
  const behaviorStr = formatBehaviorText(edge).trim();

  if (precode) actionLines.push(precode);
  if (behaviorStr) actionLines.push(behaviorStr);
  if (postcode) actionLines.push(`post: ${postcode}`);

  if (edge.labelLineBreaks) return [...formatWithManualBreaks(conditionStr, actionLines, precode, postcode, edge.labelLineBreaks), ...(protocolText ? [protocolText] : [])];

  const lines: string[] = [];
  if (conditionStr && actionLines.length > 0) {
    lines.push(`${conditionStr} / ${actionLines[0]}`);
    for (let i = 1; i < actionLines.length; i++) {
      lines.push(`    ${actionLines[i]}`);
    }
  } else if (conditionStr) {
    lines.push(conditionStr);
  } else if (actionLines.length > 0) {
    lines.push(actionLines[0]);
    for (let i = 1; i < actionLines.length; i++) {
      lines.push(`    ${actionLines[i]}`);
    }
  } else if (edge.label?.trim()) {
    lines.push(edge.label.trim());
  }

  if (protocolText) lines.push(protocolText);
  return lines;
}

/**
 * Group L standalone-page layout (transition_label_subsystem.js `formatLabelLines`):
 * "cond / pre ; behavior ; post: x", broken only after the parts listed in `breaks`.
 */
function formatWithManualBreaks(
  conditionStr: string,
  actionLines: string[],
  precode: string | undefined,
  postcode: string | undefined,
  breaks: readonly string[],
): string[] {
  if (actionLines.length === 0) return conditionStr ? [conditionStr] : [];
  const set = new Set(breaks);
  const kinds = actionLines.map((_, i) =>
    precode && i === 0 ? 'pre' : postcode && i === actionLines.length - 1 ? 'post' : 'behavior',
  );
  const lines: string[] = [];
  let current = conditionStr ? `${conditionStr} /` : '/';
  if (set.has('afterCondition') && conditionStr) {
    lines.push(current);
    current = '';
  } else {
    current += ' ';
  }
  actionLines.forEach((text, i) => {
    current += text;
    if (i === actionLines.length - 1) return;
    if ((kinds[i] === 'pre' && set.has('afterPre')) || (kinds[i] === 'behavior' && set.has('afterBehavior'))) {
      lines.push(current);
      current = '';
    } else {
      current += ' ; ';
    }
  });
  if (current) lines.push(current);
  return lines;
}

export function formatTransitionLabelText(edge: EdgeLike): string {
  return formatTransitionLabelLines(edge).join('\n');
}

export function cloneInteraction(inter?: AugmentedInteraction): AugmentedInteraction | undefined {
  if (!inter) return undefined;
  return {
    condition: {
      triggers: Array.isArray(inter.condition?.triggers) ? [...inter.condition.triggers] : [],
      localGuard: inter.condition?.localGuard,
      inheritedGuards: Array.isArray(inter.condition?.inheritedGuards)
        ? [...inter.condition.inheritedGuards]
        : undefined,
      inheritedSources: Array.isArray(inter.condition?.inheritedSources)
        ? [...inter.condition.inheritedSources]
        : undefined,
    },
    wrapper: {
      precode: inter.wrapper?.precode,
      postcode: inter.wrapper?.postcode,
    },
    behavior: {
      name: inter.behavior?.name,
      smdName: inter.behavior?.smdName,
      signature: inter.behavior?.signature,
      paRef: inter.behavior?.paRef,
      paExpression: inter.behavior?.paExpression,
      attributes: inter.behavior?.attributes ? { ...inter.behavior.attributes } : undefined,
    },
  };
}

export function normalizeExternalInteraction(raw: ExternalEdgeInput): AugmentedInteraction | undefined {
  if (raw.interaction) return cloneInteraction(raw.interaction);
  if (typeof raw.label === 'string' && raw.label.trim()) {
    return createDefaultInteraction(raw.label);
  }
  return undefined;
}
const clean = (value: string | undefined) => value?.trim() || undefined;
const cleanList = (values: readonly string[] | undefined) => (values ?? []).map((v) => v.trim()).filter(Boolean);

/**
 * Stage 2's `triggers` / `guard` / `effect` (edited in the Inspector) are the authority for the parts
 * of the interaction they cover. Returns the edge with its interaction brought in line with them, or
 * the same object when nothing differs. Inherited guards, pre/postcode, signature and PA fields are kept.
 */
export function syncInteractionWithUml<E extends TransitionEdge>(edge: E): E {
  const inter = edge.interaction;
  if (!inter) return edge;
  const triggers = cleanList(edge.triggers);
  const guard = clean(edge.guard);
  const effect = clean(edge.effect);
  const sameTriggers = JSON.stringify(triggers) === JSON.stringify(cleanList(inter.condition.triggers));
  const sameGuard = guard === clean(inter.condition.localGuard);
  const sameEffect = effect === (clean(inter.behavior.name) ?? clean(inter.behavior.smdName));
  if (sameTriggers && sameGuard && sameEffect) return edge;
  const condition = { ...inter.condition, triggers };
  if (guard) condition.localGuard = guard;
  else delete condition.localGuard;
  const behavior = { ...inter.behavior };
  if (!sameEffect) {
    // The effect was edited as a whole: it replaces both display names.
    delete behavior.smdName;
    if (effect) behavior.name = effect;
    else delete behavior.name;
  }
  return { ...edge, interaction: { ...inter, condition, behavior } };
}

/** The UML fields mirrored from an interaction (used when a file only carries the interaction). */
export function umlFieldsFromInteraction(inter: AugmentedInteraction): Pick<TransitionEdge, 'triggers' | 'guard' | 'effect'> {
  const triggers = cleanList(inter.condition.triggers);
  const guard = clean(inter.condition.localGuard);
  const effect = clean(inter.behavior.name) ?? clean(inter.behavior.smdName);
  return {
    ...(triggers.length > 0 ? { triggers } : {}),
    ...(guard ? { guard } : {}),
    ...(effect ? { effect } : {}),
  };
}
