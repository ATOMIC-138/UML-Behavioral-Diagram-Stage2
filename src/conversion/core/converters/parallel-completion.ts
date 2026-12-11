import type { ConversionDocument, ProcessNode } from "./conversion-model";

/**
 * Recognize the assignment's simple branch shape: each path has an explicit
 * continuation, possibly through an acyclic named process.
 */
export function createParallelCompletionCheck(document: ConversionDocument) {
  const definitions = new Map(
    document.equations.map(({ name, expression }) => [name, expression]),
  );
  const checked = new Map<string, boolean>();
  const visiting = new Set<string>();

  function referenceContinues(target: string): boolean {
    const cached = checked.get(target);
    if (cached !== undefined) return cached;

    const expression = definitions.get(target);
    if (!expression || visiting.has(target)) return false;

    visiting.add(target);
    const result = continues(expression);
    visiting.delete(target);
    checked.set(target, result);
    return result;
  }

  function interactionCompletes(
    node: Extract<ProcessNode, { kind: "interaction" }>,
  ): boolean {
    const target = node.metadata?.behavior.reference;
    return target === undefined || referenceContinues(target);
  }

  function continues(node: ProcessNode): boolean {
    switch (node.kind) {
      case "continuation":
        return true;
      case "reference":
        return referenceContinues(node.target);
      case "sequence":
        return node.elements.length > 0 && node.elements.every((element, index) =>
          index === node.elements.length - 1
            ? continues(element)
            : element.kind === "interaction" && interactionCompletes(element),
        );
      case "continuation_chain":
        return node.elements.length > 0 && node.elements.every((element, index) =>
          element.kind === "interaction" && index < node.elements.length - 1
            ? interactionCompletes(element)
            : continues(element),
        );
      case "alternative":
        return node.branches.length > 0 && node.branches.every(continues);
      case "region":
        return node.attributes.every((attribute) => attribute.kind === "name") &&
          continues(node.expression);
      default:
        return false;
    }
  }

  return (branches: readonly ProcessNode[]): boolean =>
    branches.length >= 2 && branches.every(continues);
}
