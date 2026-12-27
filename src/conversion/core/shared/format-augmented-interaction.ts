import type {
  AugmentedInteractionMetadata,
  RegionAttributeData,
} from "./types";

function nameText(value: string): string {
  return /^[A-Za-z_][A-Za-z0-9_]*$/.test(value)
    ? value
    : JSON.stringify(value);
}

export function formatAugmentedInteraction(
  metadata: AugmentedInteractionMetadata,
): string {
  const condition = [metadata.condition?.triggers?.length ? `on[${metadata.condition.triggers.join(", ")}]` : "",
    metadata.condition?.guard ? `guard[${metadata.condition.guard}]` : ""].filter(Boolean).join(" ") || "-";

  const wrapperParts: string[] = [];
  if (metadata.wrapper?.pre !== undefined) {
    wrapperParts.push(`pre[${JSON.stringify(metadata.wrapper.pre)}]`);
  }
  if (metadata.wrapper?.post !== undefined) {
    wrapperParts.push(`post[${JSON.stringify(metadata.wrapper.post)}]`);
  }
  const wrapper = wrapperParts.length > 0 ? wrapperParts.join(" ") : "-";

  const behaviorParts: string[] = [];
  if (metadata.behavior.name !== undefined) {
    const smdName =
      metadata.behavior.smdName !== undefined
        ? `, smd: ${nameText(metadata.behavior.smdName)}`
        : "";
    behaviorParts.push(
      `name[${nameText(metadata.behavior.name)}${smdName}]`,
    );
  }
  if (metadata.behavior.specification !== undefined) {
    behaviorParts.push(`behavior[${metadata.behavior.specification}]`);
  }

  return `(${condition}, ${wrapper}, ${behaviorParts.join(", ")})`;
}

export function formatRegionAttributes(
  attributes: readonly RegionAttributeData[],
): string {
  return attributes
    .map((attribute) => {
      switch (attribute.kind) {
        case "name":
          return JSON.stringify(attribute.value);
        case "defer":
          return `defer[${attribute.events.join(", ")}]`;
        case "invariant":
          return `invariant[${attribute.condition}]`;
      }
    })
    .join(", ");
}
