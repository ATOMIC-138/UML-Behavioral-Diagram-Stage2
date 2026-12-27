/**
 * IBD read model — DERIVED, never saved.
 *
 * The authoritative structure is the M/N/S canonical library (src/bdd/structureModel.mjs, V2:
 * definitions / features / relationships / uses / ibdContexts). src/ibd/canonical.ts derives this
 * model from it on every render, so the IBD generator, renderer and impact preview work on one typed
 * shape. Edits never change this model; they go back through the canonical APIs.
 */

export type Id = string;

/** Upper bound `'*'` = unbounded. */
export interface Multiplicity {
  lower: number;
  upper: number | '*';
}

/** Whether a declaration was declared by a designer, derived (e.g. inherited) or only proposed by a use. */
export type DeclarationStatus = 'declared' | 'inferred' | 'proposed';

export interface Provenance {
  status: DeclarationStatus;
  /** Free text: "BDD", "v1 import: part-2", "interaction i3 call site 2"… */
  source?: string;
  /** Interactions / usages that established or use this declaration. */
  interactionIds?: Id[];
}

export interface Package {
  id: Id;
  name: string;
  ownerId?: Id | null;
}

export type ClassifierKind = 'block' | 'interfaceBlock' | 'interface' | 'valueType' | 'signal' | 'actor' | 'dataType';

export interface Classifier {
  id: Id;
  kind: ClassifierKind;
  name: string;
  /** Owning package (namespace); absent = root namespace. */
  ownerId?: Id | null;
  /** Generalizations: IDs of the general classifiers. */
  generals?: Id[];
  isAbstract?: boolean;
  /** Value types: unit / quantity kind. */
  unit?: string;
  quantityKind?: string;
  /** Explicitly linked behaviors (Process Library IDs and display names). */
  behaviors?: Array<{ id: Id; name: string; classifierBehavior?: boolean }>;
  /** Named constraints shown in a constraints compartment. */
  constraints?: Array<{ id: Id; name?: string; expression: string }>;
  /** A v1 import created this type from a free-text name; bind it explicitly (see bindLegacyType). */
  legacyName?: string;
  source?: Provenance;
  [extra: string]: unknown;
}

export type PropertyKind = 'part' | 'reference' | 'value';

export interface Property {
  id: Id;
  ownerId: Id;
  /** '' = unnamed role (shown as ": Type"). */
  name: string;
  kind: PropertyKind;
  typeId: Id | null;
  /** Free-text type kept from a v1 file until the designer binds it to a declaration. */
  legacyTypeName?: string;
  multiplicity?: Multiplicity;
  defaultValue?: string;
  /** Redefined (inherited) property, subsetted properties. */
  redefines?: Id;
  alsoRedefines?: Id[];
  subsets?: Id[];
  /** Bound reference: ordered property path it is bound to, and the path multiplicity. */
  boundTo?: Id[];
  boundMultiplicity?: Multiplicity;
  /** Property-specific type: a local specialization of `typeId` used only by this property. */
  specificType?: { baseTypeId: Id; overrides?: Record<Id, string> };
  source?: Provenance;
  [extra: string]: unknown;
}

export type PortKind = 'ordinary' | 'proxy' | 'full';

export interface Port {
  id: Id;
  ownerId: Id;
  name: string;
  typeId: Id | null;
  kind: PortKind;
  /** Typed by the conjugate of `typeId` (directions reversed for this use; the contract is unchanged). */
  isConjugated?: boolean;
  multiplicity?: Multiplicity;
  /** Interfaces (UML interface or interface block IDs) offered / needed at this port (ball / socket). */
  provided?: Id[];
  required?: Id[];
  /** Redefined (inherited) port(s). */
  redefines?: Id;
  alsoRedefines?: Id[];
  source?: Provenance;
  [extra: string]: unknown;
}

export type FlowDirection = 'in' | 'out' | 'inout';

export interface FlowProperty {
  id: Id;
  ownerId: Id;
  name: string;
  direction: FlowDirection;
  typeId: Id | null;
  [extra: string]: unknown;
}

export type FeatureDirection = 'provided' | 'required' | 'providedRequired';

export interface Operation {
  id: Id;
  ownerId: Id;
  name: string;
  /** Kind: callable operation or reception of a signal. */
  kind?: 'operation' | 'reception';
  signalId?: Id;
  parameters?: Array<{ name: string; direction?: 'in' | 'out' | 'inout' | 'return'; typeId?: Id | null }>;
  /** Directed feature (on interface blocks). */
  featureDirection?: FeatureDirection;
  source?: Provenance;
  [extra: string]: unknown;
}

export interface ConnectorEnd {
  id: Id;
  /** Ordered property path from the owning context; ends with a port ID when the end is a port. */
  path: Id[];
  multiplicity?: Multiplicity;
  /** Association end bound to this connector end, when the connector is typed. */
  associationEndId?: Id;
  role?: string;
}

export interface Connector {
  id: Id;
  /** The block whose internal structure contains it. */
  ownerId: Id;
  name: string;
  kind?: 'normal' | 'binding';
  /** Association (or association block) typing the connector. */
  typeId?: Id | null;
  ends: [ConnectorEnd, ConnectorEnd];
  /** Declared direction: from end 0 to end 1 (absent = undirected; click order never sets it). */
  directed?: boolean;
  /** Connector property representing this connection, when declared (canonical `connectorProperty`). */
  property?: { id: Id; name: string; typeId: Id | null };
  source?: Provenance;
  [extra: string]: unknown;
}

export interface ItemFlow {
  id: Id;
  connectorId: Id;
  /** Index of the source end on the realizing connector; the target is the other end. */
  sourceEnd: 0 | 1;
  conveyed: Id[];
  itemProperty?: { name: string; typeId: Id | null };
  [extra: string]: unknown;
}

export interface Comment {
  id: Id;
  ownerId: Id;
  body: string;
  kind?: 'comment' | 'constraint';
  /** Annotated elements: occurrence paths (`R2/P1`) or derived connector IDs. */
  annotated: Id[];
}

/** Association typing connectors (BDD owns its notation; the IBD needs its ends). */
export interface Association {
  id: Id;
  name: string;
  ends: Array<{ id: Id; role: string; typeId: Id; multiplicity?: Multiplicity }>;
  [extra: string]: unknown;
}

/**
 * A use of the structure from the Interaction Usage Table: one call site of a reusable interaction,
 * bound to a particular role path (and port / operation when known).
 */
export interface StructureUsage {
  id: Id;
  interactionId: Id;
  callSite?: string;
  /** Context block and role path of the receiving part, e.g. Station / [R1]. */
  contextId?: Id;
  rolePath: Id[];
  portId?: Id;
  operationId?: Id;
}

export interface IbdModel {
  format: 'ibd-derived-model';
  version: 1;
  packages: Package[];
  classifiers: Classifier[];
  properties: Property[];
  ports: Port[];
  flowProperties: FlowProperty[];
  operations: Operation[];
  connectors: Connector[];
  itemFlows: ItemFlow[];
  associations: Association[];
  comments: Comment[];
  usages: StructureUsage[];
  [extra: string]: unknown;
}

export const ONE: Multiplicity = { lower: 1, upper: 1 };

export function emptyModel(): IbdModel {
  return {
    format: 'ibd-derived-model',
    version: 1,
    packages: [],
    classifiers: [],
    properties: [],
    ports: [],
    flowProperties: [],
    operations: [],
    connectors: [],
    itemFlows: [],
    associations: [],
    comments: [],
    usages: [],
  };
}

/** The record collections, in a fixed order (for readers, ID allocation and impact checks). */
export const COLLECTIONS = [
  'packages', 'classifiers', 'properties', 'ports', 'flowProperties', 'operations',
  'connectors', 'itemFlows', 'associations', 'comments', 'usages',
] as const;
export type CollectionName = (typeof COLLECTIONS)[number];
