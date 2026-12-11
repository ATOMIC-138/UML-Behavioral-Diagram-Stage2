/**
 * Teacher Task 2, section 12: required test cases 1–8 and round-trip checks.
 *
 * Each case goes through the real pipeline (parser -> Member B semantic
 * analyzer -> Member C converter -> generator -> re-parse) and checks that the
 * process-algebra behavior survives: interaction identities, strict ordering,
 * guards, optional bypass, parallelism with one shared continuation, named
 * references, regions, wrapper code, and continuation versus termination.
 */
import { describe, expect, it } from "vitest";
import { convertSource } from "../../../src/conversion/core/application/workflow";
import type { DiagramType } from "../../../src/conversion/core/shared/types";
import { parseProgram } from "../../../src/conversion/core/language/parser";
import { analyzeProgram, type SemanticProgram } from "../../../src/conversion/core/semantic";

type Direction = readonly [DiagramType, DiagramType];

/** The six directed conversions required for tests 1–6. */
const ALL_DIRECTIONS: readonly Direction[] = [
  ["SMD", "AD"],
  ["AD", "SMD"],
  ["SMD", "SD"],
  ["SD", "SMD"],
  ["AD", "SD"],
  ["SD", "AD"],
];

/** Test 7 only requires SMD <-> AD. */
const SMD_AD_DIRECTIONS: readonly Direction[] = [
  ["SMD", "AD"],
  ["AD", "SMD"],
];

/** An SD-ready interaction: display name plus a caller.operation signature. */
function msg(name: string, signature: string, guard?: string): string {
  const condition = guard === undefined ? "-" : `guard[${guard}]`;
  return `(${condition}, -, name[${name}], behavior[${signature}])`;
}

function analyze(source: string): SemanticProgram {
  const parsed = parseProgram(source);
  expect(parsed.diagnostics).toEqual([]);
  expect(parsed.ast).not.toBeNull();
  return analyzeProgram(parsed.ast!);
}

/** Removes source positions, which legitimately change after generation. */
function withoutSpans(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(withoutSpans);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value)
        .filter(([key]) => !/span/i.test(key))
        .map(([key, inner]) => [key, withoutSpans(inner)]),
    );
  }
  return value;
}

/**
 * Behavioral shape of a node: spans removed, and the AD form
 * `fork(a, b) >> join` read as the equivalent closed `a par b`, because the
 * teacher requires parallelism (not a specific notation) to be preserved.
 */
function normalize(value: unknown): unknown {
  const node = withoutSpans(value) as Record<string, unknown> | unknown[];
  return normalizeNode(node);
}

function normalizeNode(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(normalizeNode);
  if (!value || typeof value !== "object") return value;
  const node = value as Record<string, unknown>;
  const result = Object.fromEntries(
    Object.entries(node).map(([key, inner]) => [key, normalizeNode(inner)]),
  ) as Record<string, unknown>;

  if (result.kind === "continuation_chain" && Array.isArray(result.elements)) {
    const elements: unknown[] = [];
    const input = result.elements as Array<Record<string, unknown>>;
    for (let index = 0; index < input.length; index += 1) {
      const element = input[index];
      const next = input[index + 1];
      if (element?.kind === "fork" && next?.kind === "join") {
        elements.push({ kind: "parallel", branches: element.branches });
        index += 1;
      } else {
        elements.push(element);
      }
    }
    if (elements.length === 1) return elements[0];
    result.elements = elements;
  }
  return result;
}

function behaviorShape(source: string): unknown {
  return analyze(source).equations.map((equation) => ({
    name: equation.name,
    expression: normalize(equation.expression),
  }));
}

/** All `kind` values in a program, to check that no construct is introduced. */
function kindsOf(source: string): Set<string> {
  const kinds = new Set<string>();
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      const node = value as Record<string, unknown>;
      if (typeof node.kind === "string") kinds.add(node.kind);
      Object.values(node).forEach(visit);
    }
  };
  analyze(source).equations.forEach((equation) => visit(equation.expression));
  return kinds;
}

function interactionNames(source: string): string[] {
  const names: string[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
    } else if (value && typeof value === "object") {
      const node = value as Record<string, unknown>;
      if (node.kind === "interaction") names.push(node.name as string);
      Object.values(node).forEach(visit);
    }
  };
  analyze(source).equations.forEach((equation) => visit(equation.expression));
  return names;
}

/**
 * Converts in one direction and checks the common requirements: clean
 * success, valid re-parse, complete semantics, same behavior as the source.
 */
function convertAndCheck(source: string, [from, to]: Direction): string {
  const result = convertSource(source, from, to);
  expect(result.status, `${from} -> ${to}`).toBe("success");
  expect(result.reparsed, `${from} -> ${to}`).toBe(true);
  expect(result.output, `${from} -> ${to}`).not.toBeNull();
  const output = result.output!;

  const semantic = analyze(output);
  expect(semantic.status, `${from} -> ${to}: ${output}`).toBe("valid_complete");
  expect(behaviorShape(output), `${from} -> ${to}: ${output}`).toEqual(
    behaviorShape(source),
  );
  expect(interactionNames(output), `${from} -> ${to}`).toEqual(
    interactionNames(source),
  );
  return output;
}

const TEST_1_STRICT = `System = ${[
  msg("Login", "Client.login(In: user)"),
  msg("Browse", "Client.browse(Out: items)"),
  msg("Checkout", "Client.checkout(In: cart; Out: order)"),
]
  .map((interaction) => `(${interaction} . C)`)
  .join(" >> ")}`;

const TEST_2_GUARDED_ALT =
  `System = (${msg("Approve", "Bank.approve(In: amount)", "amount <= limit")} . C)` +
  ` alt (${msg("Reject", "Bank.reject(In: amount)", "amount > limit")} . C)` +
  ` >> (${msg("Notify", "Bank.notify(Out: status)")} . C)`;

const TEST_3_OPTIONAL =
  `System = ((${msg("AddCoupon", "Cart.addCoupon(In: code)")} . C) alt C)` +
  ` >> (${msg("Pay", "Cart.pay(Out: receipt)")} . C)`;

const TEST_4_PARALLEL =
  `System = ((${msg("Pack", "Store.pack(In: order)")} . C)` +
  ` par (${msg("Invoice", "Store.invoice(In: order)")} . C))` +
  ` >> (${msg("Ship", "Store.ship(Out: tracking)")} . C)`;

const TEST_5_REFERENCE =
  `ProcessPayment = (${msg("Authorize", "Bank.authorize(In: card)")} . C)` +
  ` >> (${msg("Capture", "Bank.capture(Out: receipt)")} . C)\n` +
  `MainProcess = (ref ProcessPayment) >> (${msg("Confirm", "Shop.confirm(Out: order)")} . C)`;

const TEST_6_REGION =
  `System = (["Checkout"]: (${msg("Review", "Shop.review(In: cart)")} . C)` +
  ` >> ((${msg("Card", "Shop.payCard(In: card)")} . C)` +
  ` alt (${msg("Cash", "Shop.payCash(In: amount)")} . C)))` +
  ` >> (${msg("Thanks", "Shop.thank(Out: message)")} . C)`;

const TEST_7_WRAPPER =
  'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . C';

describe("Task 2 section 12: required test cases", () => {
  it("source examples are complete under the teacher continuation rule", () => {
    for (const source of [
      TEST_1_STRICT,
      TEST_2_GUARDED_ALT,
      TEST_3_OPTIONAL,
      TEST_4_PARALLEL,
      TEST_5_REFERENCE,
      TEST_6_REGION,
      TEST_7_WRAPPER,
    ]) {
      const result = analyze(source);
      expect(result.status, source).toBe("valid_complete");
      expect(result.diagnostics, source).toEqual([]);
    }
  });

  it("test 1: three strictly sequenced interactions stay strict in all six directions", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_1_STRICT, direction);
      expect(interactionNames(output)).toEqual(["Login", "Browse", "Checkout"]);
      const kinds = kindsOf(output);
      expect(kinds.has("parallel"), `${direction}`).toBe(false);
      expect(kinds.has("alternative"), `${direction}`).toBe(false);
      expect(kinds.has("extension"), `${direction}`).toBe(false);
    }
  });

  it("test 2: two guarded alternatives keep their guards and the shared continuation", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_2_GUARDED_ALT, direction);
      const expression = analyze(output).equations[0].expression;
      expect(expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          {
            kind: "alternative",
            branches: [
              {
                elements: [
                  {
                    name: "Approve",
                    metadata: { condition: { guard: "amount <= limit" } },
                  },
                  { kind: "continuation" },
                ],
              },
              {
                elements: [
                  {
                    name: "Reject",
                    metadata: { condition: { guard: "amount > limit" } },
                  },
                  { kind: "continuation" },
                ],
              },
            ],
          },
          { elements: [{ name: "Notify" }, { kind: "continuation" }] },
        ],
      });
      expect(interactionNames(output).filter((name) => name === "Notify")).toHaveLength(1);
    }
  });

  it("test 3: the optional interaction keeps its skip route before the continuation", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_3_OPTIONAL, direction);
      expect(analyze(output).equations[0].expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          {
            kind: "alternative",
            branches: [
              { kind: "sequence", elements: [{ name: "AddCoupon" }, { kind: "continuation" }] },
              { kind: "continuation", resolution: "resolved" },
            ],
          },
          { elements: [{ name: "Pay" }, { kind: "continuation" }] },
        ],
      });
    }
  });

  it("test 4: two parallel branches stay parallel and share one continuation", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_4_PARALLEL, direction);
      const kinds = kindsOf(output);
      expect(kinds.has("alternative"), `${direction}`).toBe(false);
      expect(interactionNames(output).filter((name) => name === "Ship")).toHaveLength(1);
      expect(normalize(analyze(output).equations[0].expression)).toMatchObject({
        kind: "continuation_chain",
        elements: [
          {
            kind: "parallel",
            branches: [
              { elements: [{ name: "Pack" }, { kind: "continuation" }] },
              { elements: [{ name: "Invoice" }, { kind: "continuation" }] },
            ],
          },
          { elements: [{ name: "Ship" }, { kind: "continuation" }] },
        ],
      });
    }

    // State-machine parallelism becomes AD fork/join synchronization.
    const toActivity = convertSource(TEST_4_PARALLEL, "SMD", "AD");
    expect(kindsOf(toActivity.output!).has("fork")).toBe(true);
    expect(kindsOf(toActivity.output!).has("join")).toBe(true);
  });

  it("test 5: a named reference stays a reference and is not inlined", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_5_REFERENCE, direction);
      const semantic = analyze(output);
      expect(semantic.entryEquation).toBe("MainProcess");
      expect(semantic.referenceTable.references).toMatchObject([
        { target: "ProcessPayment", fromEquation: "MainProcess", defined: true },
      ]);
      // The referenced behavior is defined once, not copied into the caller.
      expect(interactionNames(output).filter((name) => name === "Authorize")).toHaveLength(1);
      const main = semantic.referenceTable.definitions["MainProcess"];
      expect(main.expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          { kind: "reference", target: "ProcessPayment", resolution: "resolved" },
          { elements: [{ name: "Confirm" }, { kind: "continuation" }] },
        ],
      });
    }
  });

  it("test 6: a simple nested region stays identifiable in all six directions", () => {
    for (const direction of ALL_DIRECTIONS) {
      const output = convertAndCheck(TEST_6_REGION, direction);
      expect(analyze(output).equations[0].expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          {
            kind: "region",
            expression: {
              kind: "continuation_chain",
              elements: [
                { elements: [{ name: "Review" }, { kind: "continuation" }] },
                { kind: "alternative" },
              ],
            },
          },
          { elements: [{ name: "Thanks" }, { kind: "continuation" }] },
        ],
      });
      expect(output).toContain('["Checkout"]');
    }
  });

  it("test 7: guard, precode, behavior and postcode survive SMD <-> AD", () => {
    for (const direction of SMD_AD_DIRECTIONS) {
      const output = convertAndCheck(TEST_7_WRAPPER, direction);
      expect(analyze(output).equations[0].expression).toMatchObject({
        kind: "sequence",
        elements: [
          {
            kind: "interaction",
            name: "Calculate",
            metadata: {
              condition: { guard: "i < 3" },
              wrapper: { pre: "i = 0", post: "i++" },
              behavior: { name: "Calculate" },
            },
          },
          { kind: "continuation" },
        ],
      });
    }
  });

  it("test 8: continuation continues, termination stays termination", () => {
    const continuing = "System = (i1 . C) >> (i2 . C)";
    const terminating = "System = (i1 . 0) >> (i2 . C)";
    const symbolic = "System = (i1 . ©) >> (i2 . ◉)";

    // A C followed by >> continues into the next region.
    expect(analyze(continuing).equations[0].expression).toMatchObject({
      kind: "continuation_chain",
      elements: [
        { elements: [{ name: "i1" }, { kind: "continuation", resolution: "resolved" }] },
        { elements: [{ name: "i2" }, { kind: "continuation", resolution: "resolved" }] },
      ],
    });

    for (const direction of ALL_DIRECTIONS) {
      convertAndCheck(continuing, direction);

      // Termination is never silently turned into continuation (or back).
      const terminated = convertAndCheck(terminating, direction);
      expect(analyze(terminated).equations[0].expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          { elements: [{ name: "i1" }, { kind: "terminal", marker: "0" }] },
          { elements: [{ name: "i2" }, { kind: "continuation" }] },
        ],
      });

      const marked = convertAndCheck(symbolic, direction);
      expect(analyze(marked).equations[0].expression).toMatchObject({
        kind: "continuation_chain",
        elements: [
          { elements: [{ name: "i1" }, { kind: "continuation", marker: "©" }] },
          { elements: [{ name: "i2" }, { kind: "terminal", marker: "◉" }] },
        ],
      });
    }
  });
});

describe("Task 2 section 12: round-trip checks", () => {
  const SUPPORTED_EXAMPLES: Array<[string, string]> = [
    ["strict sequence", TEST_1_STRICT],
    ["guarded alternative", TEST_2_GUARDED_ALT],
    ["optional behavior", TEST_3_OPTIONAL],
    ["simple parallel", TEST_4_PARALLEL],
    ["named reference", TEST_5_REFERENCE],
    ["nested region", TEST_6_REGION],
    ["guard and wrapper code", TEST_7_WRAPPER],
  ];

  function roundTrip(source: string, path: readonly DiagramType[]): string {
    let current = source;
    for (let index = 0; index < path.length - 1; index += 1) {
      current = convertAndCheck(current, [path[index], path[index + 1]]);
    }
    return current;
  }

  it("SMD -> AD -> SMD preserves behavior and interaction information", () => {
    for (const [label, source] of SUPPORTED_EXAMPLES) {
      const final = roundTrip(source, ["SMD", "AD", "SMD"]);
      expect(withoutSpans(analyze(final).equations), label).toEqual(
        withoutSpans(analyze(source).equations),
      );
    }
  });

  it("SD -> SMD -> SD preserves behavior and interaction information", () => {
    for (const [label, source] of SUPPORTED_EXAMPLES) {
      const final = roundTrip(source, ["SD", "SMD", "SD"]);
      expect(withoutSpans(analyze(final).equations), label).toEqual(
        withoutSpans(analyze(source).equations),
      );
    }
  });
});
