// Pure fragment property helpers shared by the native inspector and state updates.
// They deliberately do not change PA structure or infer membership from coordinates.

export function readLoopBounds(fragment) {
  if (fragment.loopBounds !== undefined) return { ...fragment.loopBounds };
  // Older layouts stored bounds only as a rendered note. Migrate recognizable
  // notes on edit; never interpret unrelated free-form notes as bounds.
  const match = /^\(\s*(\d*)\s*,\s*(\d+|\*)?\s*\)$/.exec(fragment.headerNote || "");
  if (!match) return {};
  return { ...(match[1] ? { min: match[1] } : {}), ...(match[2] ? { max: match[2] } : {}) };
}

export function normalizeLoopBounds(min, max) {
  const lo = String(min ?? "").trim();
  const hi = String(max ?? "").trim();
  if (lo && !/^\d+$/.test(lo)) throw new Error("Minimum must be a non-negative integer or blank.");
  if (hi && !/^(\d+|\*)$/.test(hi)) throw new Error("Maximum must be a non-negative integer, *, or blank.");
  if (lo && hi && hi !== "*" && BigInt(lo) > BigInt(hi)) {
    throw new Error("Minimum cannot exceed maximum.");
  }
  return { ...(lo ? { min: lo } : {}), ...(hi ? { max: hi } : {}) };
}

// Preserve the existing (0,max) display for legacy max-only inputs. The
// underlying min remains omitted. A blank maximum is shown as blank, not zero.
export function loopBoundsLabel(bounds) {
  if (bounds.min === undefined && bounds.max === undefined) return "";
  return `(${bounds.min ?? "0"},${bounds.max ?? ""})`;
}

export function editableOperandGuards(fragment) {
  if (fragment.operands?.length) return fragment.operands.map(op => op.guard ?? "");
  // A legacy multi-operator may have no structured operand list; editing its
  // top-level guard must not manufacture operands or membership.
  return [fragment.guard ?? ""];
}

export function applyOperandGuards(fragment, guards) {
  if (!Array.isArray(guards)) return;
  if (fragment.operands?.length) {
    if (guards.length !== fragment.operands.length) throw new Error("Edit existing operand guards individually.");
    fragment.operands = fragment.operands.map((operand, index) => ({
      ...operand,
      guard: String(guards[index] ?? "").trim(),
    }));
    // A legacy top-level guard is not a second copy of an operand guard.
    // Keep its explicit value when multiple operands exist.
    if (guards.length === 1) {
      if (fragment.guard !== undefined) fragment.guard = fragment.operands[0].guard;
    }
  } else {
    if (guards.length !== 1) throw new Error("Edit the existing fragment guard.");
    const guard = String(guards[0] ?? "").trim();
    if (guard) fragment.guard = guard;
    else delete fragment.guard;
  }
}

export function availableInteractionIds(model) {
  const definitions = model.meta?.context?.interactions;
  const ids = new Set(definitions && typeof definitions === "object" && !Array.isArray(definitions)
    ? Object.keys(definitions) : []);
  for (const message of model.messages || []) if (message.interaction) ids.add(message.interaction);
  return [...ids].sort();
}

// Both raw and laid-out SD definitions have the same participant ID contract.
export function referenceParticipants(definition) {
  return (definition?.lifelines || []).map(line => typeof line === "string"
    ? { id: line, label: line }
    : { id: line.id, label: line.label || line.id });
}
