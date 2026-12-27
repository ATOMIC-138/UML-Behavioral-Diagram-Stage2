export interface ProcessDefinition {
  name: string;
  processAlgebra: string;
  /** Optional definition-owned model records, not a parent occurrence or layout. */
  context?: Record<string, unknown>;
}

interface RegistryData {
  schemaVersion: '1.0';
  definitions: ProcessDefinition[];
}

// Allows tests to supply an in-memory storage implementation.
export interface RegistryStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export class ReferenceRegistry {
  private readonly storageKey: string;
  readonly namespace: string;

  // Each project revision owns its definitions, even if it shares a native model ID.
  static isolated(modelId: string): ReferenceRegistry {
    let data: string | null = null;
    return new ReferenceRegistry(modelId, {
      getItem: () => data,
      setItem: (_key, value) => { data = value; },
    }, false);
  }

  constructor(
    modelId: string,
    private readonly storage: RegistryStorage = window.localStorage,
    readonly canShare = true,
  ) {
    if (!modelId.trim()) {
      throw new Error('Model ID must not be empty.');
    }

    this.namespace = modelId.trim();
    this.storageKey =
      `smd:reference-registry:${encodeURIComponent(modelId.trim())}`;
  }

  private static normalizeName(name: unknown): string {
    if (typeof name !== 'string' || !name.trim()) {
      throw new Error('Reference name must not be empty.');
    }

    return name.trim();
  }

  private static normalizeDefinition(processAlgebra: unknown): string {
    if (
      typeof processAlgebra !== 'string' ||
      !processAlgebra.trim()
    ) {
      throw new Error('Process-algebra definition must not be empty.');
    }

    // Preserve the original expression; parsing belongs to the existing parser.
    return processAlgebra;
  }

  static validateDefinitions(entries: unknown): ProcessDefinition[] {
    if (!Array.isArray(entries)) throw new Error('Invalid project reference definitions.');
    const names = new Set<string>();
    return entries.map((entry) => {
      if (!entry || typeof entry !== 'object') throw new Error('Invalid project reference definition.');
      const candidate = entry as { name?: unknown; processAlgebra?: unknown; context?: unknown };
      const name = ReferenceRegistry.normalizeName(candidate.name);
      const processAlgebra = ReferenceRegistry.normalizeDefinition(candidate.processAlgebra);
      if (names.has(name)) throw new Error(`Duplicate reference name "${name}".`);
      names.add(name);
      if (candidate.context !== undefined && (!candidate.context || typeof candidate.context !== 'object' || Array.isArray(candidate.context)))
        throw new Error('Invalid reference definition context.');
      return { name, processAlgebra, ...(candidate.context === undefined ? {} : { context: structuredClone(candidate.context as Record<string, unknown>) }) };
    });
  }

  private validateName(name: string): string {
    return ReferenceRegistry.normalizeName(name);
  }

  private validateDefinition(processAlgebra: string): string {
    return ReferenceRegistry.normalizeDefinition(processAlgebra);
  }

  private read(): RegistryData {
    let raw: string | null;

    try {
      raw = this.storage.getItem(this.storageKey);
    } catch {
      throw new Error('Unable to read the reference registry.');
    }

    if (raw === null) {
      return {
        schemaVersion: '1.0',
        definitions: [],
      };
    }

    let parsed: unknown;

    try {
      parsed = JSON.parse(raw);
    } catch {
      throw new Error('Reference registry contains invalid JSON.');
    }

    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      !('schemaVersion' in parsed) ||
      parsed.schemaVersion !== '1.0' ||
      !('definitions' in parsed) ||
      !Array.isArray(parsed.definitions)
    ) {
      throw new Error('Unsupported or invalid reference registry format.');
    }

    return { schemaVersion: '1.0', definitions: ReferenceRegistry.validateDefinitions(parsed.definitions) };
  }

  private write(data: RegistryData): void {
    try {
      this.storage.setItem(this.storageKey, JSON.stringify(data));
    } catch {
      throw new Error(
        'Unable to save the reference registry. Check browser storage permissions or available space.',
      );
    }
  }

  list(): ProcessDefinition[] {
    return this.read().definitions;
  }

  replaceAll(entries: unknown): ProcessDefinition[] {
    const definitions = ReferenceRegistry.validateDefinitions(entries);
    this.write({ schemaVersion: '1.0', definitions });
    return definitions;
  }

  resolve(name: string): ProcessDefinition {
    const referenceName = this.validateName(name);
    const definition = this.read().definitions.find(
      (entry) => entry.name === referenceName,
    );

    if (!definition) {
      throw new Error(`Reference "${referenceName}" was not found.`);
    }

    return definition;
  }

  create(name: string, processAlgebra: string, context?: Record<string, unknown>): ProcessDefinition {
    const referenceName = this.validateName(name);
    const expression = this.validateDefinition(processAlgebra);
    const data = this.read();

    if (data.definitions.some((entry) => entry.name === referenceName)) {
      throw new Error(`Reference "${referenceName}" already exists.`);
    }

    const definition: ProcessDefinition = {
      name: referenceName,
      processAlgebra: expression,
      ...(context === undefined ? {} : { context: structuredClone(context) }),
    };

    data.definitions.push(definition);
    this.write(data);

    return { ...definition };
  }

  update(name: string, processAlgebra: string, context?: Record<string, unknown>): ProcessDefinition {
    const referenceName = this.validateName(name);
    const expression = this.validateDefinition(processAlgebra);
    const data = this.read();
    const index = data.definitions.findIndex(
      (entry) => entry.name === referenceName,
    );

    if (index === -1) {
      throw new Error(`Reference "${referenceName}" was not found.`);
    }

    const definition: ProcessDefinition = {
      name: referenceName,
      processAlgebra: expression,
      ...(context !== undefined ? { context: structuredClone(context) } :
        data.definitions[index].processAlgebra === expression && data.definitions[index].context
          ? { context: data.definitions[index].context } : {}),
    };

    data.definitions[index] = definition;
    this.write(data);

    return { ...definition };
  }
}
