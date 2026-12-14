import { parseProgram } from "../language/parser";
import type { Diagnostic, DiagramType } from "../shared/types";
import type { ConversionResult } from "../application/result-types";
import type { ConversionDocument, ProcessNode } from "./conversion-model";
import { findConversionRule } from "./rules";
import { createParallelCompletionCheck } from "./parallel-completion";
import {
  formatAugmentedInteraction,
  formatRegionAttributes,
} from "../shared/format-augmented-interaction";

interface ConvertOptions {
  source: DiagramType;
  target: DiagramType;
}

interface RenderedNode {
  text: string;
  precedence: number;
  appendToChain?: boolean;
}

interface RenderOptions extends ConvertOptions {
  branchesContinue: ReturnType<typeof createParallelCompletionCheck>;
}

const PRECEDENCE: Record<ProcessNode["kind"], number> = {
  continuation_chain: 0,
  alternative: 1,
  parallel: 2,
  region: 4,
  sequence: 3,
  interaction: 4,
  continuation: 4,
  terminal: 4,
  reference: 4,
  fork: 4,
  join: 4,
  extension: 4,
};

function warning(
  code: string,
  message: string,
  equationName?: string,
): Diagnostic {
  return {
    code,
    severity: "warning",
    message,
    ...(equationName ? { equationName } : {}),
  };
}

function openParallelWarning(
  options: ConvertOptions,
  equationName: string,
): Diagnostic {
  return warning(
    "CONVERSION_PARALLEL_REQUIRES_CLOSED_BRANCHES",
    `Cannot convert parallel behavior from ${options.source} to ${options.target}; each branch must reach C or © without nested concurrency or unresolved or recursive references.`,
    equationName,
  );
}

function renderNode(
  node: ProcessNode,
  options: RenderOptions,
  equationName: string,
  diagnostics: Diagnostic[],
  appliedRules: Set<string>,
): RenderedNode | null {
  const rule = findConversionRule(options.source, options.target, node.kind);
  if (!rule) {
    diagnostics.push(
      warning(
        "CONVERSION_UNSUPPORTED_CONSTRUCT",
        `Cannot convert ${node.kind === "extension" ? node.construct : node.kind} from ${options.source} to ${options.target}; no conversion rule is registered.`,
        equationName,
      ),
    );
    return null;
  }
  if (rule.action === "unsupported") {
    const sourceMismatch =
      node.kind === "extension" && node.sourceForm !== options.source;
    diagnostics.push(
      warning(
        sourceMismatch
          ? "CONVERSION_SOURCE_MISMATCH"
          : "CONVERSION_UNSUPPORTED_CONSTRUCT",
        sourceMismatch
          ? `Construct ${JSON.stringify(node.construct)} belongs to ${node.sourceForm}, but the selected source form is ${options.source}.`
          : `Cannot convert ${node.kind === "extension" ? node.construct : node.kind} from ${options.source} to ${options.target}; no conversion rule is registered.`,
        equationName,
      ),
    );
    return null;
  }

  if (node.kind !== "parallel" || rule.action !== "transform") {
    appliedRules.add(rule.id);
  }

  switch (node.kind) {
    case "interaction":
      return {
        text: node.metadata
          ? formatAugmentedInteraction(node.metadata)
          : node.name,
        precedence: PRECEDENCE.interaction,
      };
    case "continuation":
      if (node.resolution !== "resolved") {
        diagnostics.push(
          warning(
            node.resolution === "unknown"
              ? "CONVERSION_CONTINUATION_UNCHECKED"
              : "CONVERSION_UNRESOLVED_CONTINUATION",
            node.resolution === "unknown"
              ? "Continuation is preserved, but semantic resolution has not been provided."
              : "Unresolved continuation is preserved in the output.",
            equationName,
          ),
        );
      }
      return {
        text: node.marker ?? "C",
        precedence: PRECEDENCE.continuation,
      };
    case "terminal":
      return { text: node.marker, precedence: PRECEDENCE.terminal };
    case "reference":
      if (node.resolution !== "resolved") {
        diagnostics.push(
          warning(
            node.resolution === "unknown"
              ? "CONVERSION_REFERENCE_UNCHECKED"
              : "CONVERSION_UNRESOLVED_REFERENCE",
            node.resolution === "unknown"
              ? `Reference to ${JSON.stringify(node.target)} is preserved, but semantic resolution has not been provided.`
              : `Unresolved reference to ${JSON.stringify(node.target)} is preserved in the output.`,
            equationName,
          ),
        );
      }
      return { text: `ref ${node.target}`, precedence: PRECEDENCE.reference };
    case "extension":
      return null;
    case "continuation_chain": {
      const elements: ProcessNode[] = [];
      for (let index = 0; index < node.elements.length; index += 1) {
        const element = node.elements[index];
        const next = node.elements[index + 1];
        if (
          options.source === "AD" &&
          (options.target === "SMD" || options.target === "SD") &&
          element.kind === "fork" &&
          next?.kind === "join"
        ) {
          if (!options.branchesContinue(element.branches)) {
            diagnostics.push(openParallelWarning(options, equationName));
            return null;
          }
          const transformRule = findConversionRule(
            options.source,
            options.target,
            "fork",
          );
          if (transformRule?.action === "transform") {
            appliedRules.add(transformRule.id);
          }
          elements.push({ kind: "parallel", branches: element.branches });
          index += 1;
          continue;
        }
        elements.push(element);
      }
      return renderComposite(
        elements,
        ">>",
        PRECEDENCE.continuation_chain,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
    }
    case "sequence":
      return renderComposite(
        node.elements,
        ".",
        PRECEDENCE.sequence,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
    case "alternative":
      return renderComposite(
        node.branches,
        "alt",
        PRECEDENCE.alternative,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
    case "parallel":
      if (rule.action === "transform" && options.target === "AD") {
        if (!options.branchesContinue(node.branches)) {
          diagnostics.push(openParallelWarning(options, equationName));
          return null;
        }
        const fork = renderFork(
          node.branches,
          options,
          equationName,
          diagnostics,
          appliedRules,
        );
        if (!fork) return null;
        appliedRules.add(rule.id);
        return {
          text: `${fork.text} >> join`,
          precedence: PRECEDENCE.continuation_chain,
          appendToChain: true,
        };
      }
      return renderComposite(
        node.branches,
        "par",
        PRECEDENCE.parallel,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
    case "region": {
      const expression = renderNode(
        node.expression,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
      if (!expression) return null;
      return {
        text: `([${formatRegionAttributes(node.attributes)}]: ${expression.text})`,
        precedence: PRECEDENCE.region,
      };
    }
    case "fork":
      if (rule.action === "transform") {
        diagnostics.push(
          warning(
            "CONVERSION_FORK_REQUIRES_ADJACENT_JOIN",
            `AD to ${options.target} conversion currently supports only a default fork immediately followed by join in the same '>>' chain.`,
            equationName,
          ),
        );
        return null;
      }
      return renderFork(
        node.branches,
        options,
        equationName,
        diagnostics,
        appliedRules,
      );
    case "join":
      if (rule.action === "transform") {
        diagnostics.push(
          warning(
            "CONVERSION_JOIN_REQUIRES_ADJACENT_FORK",
            `AD to ${options.target} conversion supports a default join only when it immediately follows its fork in the same '>>' chain.`,
            equationName,
          ),
        );
        return null;
      }
      return { text: "join", precedence: PRECEDENCE.join };
  }
}

function renderFork(
  branches: ProcessNode[],
  options: RenderOptions,
  equationName: string,
  diagnostics: Diagnostic[],
  appliedRules: Set<string>,
): RenderedNode | null {
  const rendered = branches.map((branch) =>
    renderNode(branch, options, equationName, diagnostics, appliedRules),
  );
  if (rendered.some((branch) => branch === null)) return null;
  return {
    text: `fork(${(rendered as RenderedNode[]).map((branch) => branch.text).join(", ")})`,
    precedence: PRECEDENCE.fork,
  };
}

function renderComposite(
  children: ProcessNode[],
  operator: "." | ">>" | "alt" | "par",
  precedence: number,
  options: RenderOptions,
  equationName: string,
  diagnostics: Diagnostic[],
  appliedRules: Set<string>,
): RenderedNode | null {
  const rendered = children.map((child) =>
    renderNode(child, options, equationName, diagnostics, appliedRules),
  );
  if (rendered.some((child) => child === null)) return null;
  if (rendered.length === 1) return rendered[0];

  const text = (rendered as RenderedNode[])
    .map((child) => {
      // The course grammar requires grouping when composing operators.
      // A generated fork/join pair stays adjacent within its containing chain.
      const group = child.precedence < PRECEDENCE.interaction &&
        !(operator === ">>" && child.appendToChain);
      return group ? `(${child.text})` : child.text;
    })
    .join(` ${operator} `);
  return { text, precedence };
}

export function convertDocument(
  document: ConversionDocument,
  options: ConvertOptions,
): ConversionResult {
  const diagnostics = [...(document.diagnostics ?? [])];
  if (diagnostics.some((diagnostic) => diagnostic.severity === "error")) {
    return {
      status: "unsupported",
      target: options.target,
      output: null,
      diagnostics,
      appliedRules: [],
      reparsed: false,
    };
  }
  const appliedRules = new Set<string>();
  const renderOptions: RenderOptions = {
    ...options,
    branchesContinue: createParallelCompletionCheck(document),
  };
  const outputEquations: string[] = [];
  let unsupported = false;

  if (document.equations.length === 0) {
    return {
      status: "unsupported",
      target: options.target,
      output: null,
      diagnostics: [
        ...diagnostics,
        warning("CONVERSION_EMPTY_DOCUMENT", "There are no equations to convert."),
      ],
      appliedRules: [],
      reparsed: false,
    };
  }

  if (document.completeness === "incomplete") {
    diagnostics.push(
      warning(
        "CONVERSION_INCOMPLETE_SOURCE",
        "The source system is incomplete; conversion preserves unresolved information.",
      ),
    );
  } else if (document.completeness !== "complete") {
    diagnostics.push({
      code: "CONVERSION_COMPLETENESS_UNCHECKED",
      severity: "information",
      message:
        "Semantic completeness has not been provided; conversion preserves references and continuations without resolving them.",
    });
  }

  for (const equation of document.equations) {
    const expression = renderNode(
      equation.expression,
      renderOptions,
      equation.name,
      diagnostics,
      appliedRules,
    );
    if (!expression) {
      unsupported = true;
      continue;
    }
    outputEquations.push(`${equation.name} = ${expression.text}`);
  }

  if (unsupported || outputEquations.length !== document.equations.length) {
    return {
      status: "unsupported",
      target: options.target,
      output: null,
      diagnostics,
      appliedRules: [...appliedRules],
      reparsed: false,
    };
  }

  const output = outputEquations.join("\n");
  const parsed = parseProgram(output);
  if (!parsed.ast || parsed.diagnostics.length > 0) {
    diagnostics.push(
      ...parsed.diagnostics.map((diagnostic) => ({
        ...diagnostic,
        code: `CONVERSION_REPARSE_${diagnostic.code}`,
        message: `Generated ${options.target} output failed syntax validation: ${diagnostic.message}`,
      })),
    );
    return {
      status: "unsupported",
      target: options.target,
      output: null,
      diagnostics,
      appliedRules: [...appliedRules],
      reparsed: false,
    };
  }

  return {
    status: diagnostics.some(
      (diagnostic) => diagnostic.severity !== "information",
    )
      ? "success_with_warnings"
      : "success",
    target: options.target,
    output,
    diagnostics,
    appliedRules: [...appliedRules],
    reparsed: true,
    targetAst: parsed.ast,
  };
}
