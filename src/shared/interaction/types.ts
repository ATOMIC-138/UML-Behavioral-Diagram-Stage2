/**
 * Common interaction representation shared by the State Machine (SMD), Sequence (SD) and
 * Activity (AD) editors — Task 4, Consolidation of Interaction Representations (Groups L & Q).
 *
 * One `InteractionDefinition` describes an interaction once; diagram elements refer to it by `id`:
 *   - an SD message      (`SequenceMessage.interaction`)
 *   - an AD action node  (`node.interaction`)
 *   - an SMD transition  (`TransitionEdge.interactionRef`, planned — today the edge embeds a copy)
 *
 * Common information sits at the top level. Fields whose meaning is specific to one diagram type
 * live in `smd`, `sd` or `ad`, so consolidation does not erase real semantic differences.
 * `extra` keeps any field a legacy format had that this model does not understand, so every
 * adapter round-trips losslessly.
 */

/** UML message sorts used by the Sequence Diagram editor (canonical names). */
export type MessageSort = 'synchronous' | 'asynchronous' | 'reply' | 'self' | 'create' | 'destroy' | 'found' | 'lost';

/** How the behavior of an interaction is specified. */
export interface BehaviorSpec {
  /** Free behavior text as written in process algebra `behavior[...]`, e.g. `Order.process()` or `ref Validate`. */
  specification?: string;
  /** Name of a referenced process / interaction (`ref Name`, SMD "PA reference", AD call behavior). */
  reference?: string;
  /** An inline process-algebra expression for the behavior. */
  expression?: string;
}

/** State-machine–specific parts (transition labels). */
export interface SmdInteractionPart {
  /** Event triggers; the first one is the classic `trigger` of `trigger [guard] / effect`. */
  triggers?: string[];
  /** Guards inherited from enclosing states (shown, not owned). */
  inheritedGuards?: string[];
  inheritedSources?: string[];
  /** Name shown on SMD labels when it differs from the interaction name (`name[x, smd: y]`). */
  smdName?: string;
  /** Which behavior representation the SMD label shows. */
  displayMode?: 'name' | 'signature' | 'paRef' | 'paExpression';
}

/** Sequence-diagram–specific parts (messages). */
export interface SdInteractionPart {
  messageSort?: MessageSort;
  asyncKind?: 'call' | 'signal';
}

/**
 * Activity-diagram–specific parts of a PrettyAD interaction definition
 * (see public/activity-lib/pad/builder.js `interaction()`).
 */
export interface AdInteractionPart {
  /** Node kind (action, call, accept, acceptTime, send, object, centralBuffer, dataStore); `action` when absent. */
  kind?: string;
  /** Raw `type`: an object type for object nodes, or a node kind in older (P01-style) definitions. */
  type?: string;
  /** Object state, e.g. `[paid]`. */
  state?: string;
  /** Stereotype keyword, e.g. `«datastore»`. */
  keyword?: string;
  /** Swimlane the node is placed in. */
  lane?: string;
  /** Input / output pin specifications. */
  inputs?: unknown[];
  outputs?: unknown[];
  /** Note attached to the node. */
  note?: string;
}

export interface InteractionDefinition {
  /** Stable identifier used by diagram elements and process algebra (e.g. `i1`). */
  id: string;
  /** Human-readable interaction name / label (`Receive Order`, `onExportClick()`). */
  name?: string;
  /** Lifeline / participant that sends the interaction; `null` = found message (no sender). */
  caller?: string | null;
  /** Lifeline / participant that receives it; `null` = lost message (no receiver). */
  callee?: string | null;
  /** Operation invoked on the callee, parsed from a signature when one is given. */
  operation?: string;
  /** Optional stable Structure Library references (when bound to BDD declarations). */
  operationRefId?: string;
  signalRefId?: string;
  receiverTypeId?: string;
  receiverRoleId?: string;
  arguments?: string[];
  returnValue?: string;
  /** Operation signature text as written (`Order.process(id: int) : bool`). */
  signature?: string;
  /** The interaction's own guard (SMD local guard, SD message guard, conversion `condition.guard`). */
  guard?: string;
  /** Code run before / after the behavior (augmented-interaction wrapper, AD pre/post). */
  pre?: string;
  post?: string;
  behavior?: BehaviorSpec;
  smd?: SmdInteractionPart;
  sd?: SdInteractionPart;
  ad?: AdInteractionPart;
  /** Unknown fields from the source format, written back unchanged. */
  extra?: Record<string, unknown>;
}

/** Interaction definitions of one document / project, keyed by id. */
export type InteractionLibrary = Record<string, InteractionDefinition>;

/** The diagram family an element or display convention belongs to. */
export type DiagramKind = 'smd' | 'sd' | 'ad';
