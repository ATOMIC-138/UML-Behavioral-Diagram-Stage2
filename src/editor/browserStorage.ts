import { exportDocument, loadSavedDocument } from '../model/serialization';
import {
  createBrowserDocumentStore,
  sanitizeDocumentName,
  type StoredDocumentEntry,
} from '../shared/documentStorage';
import type { StateMachineDocument } from '../types/graph';

export const SMD_STORAGE_PREFIX = 'smd:layout:';

export type SavedStateMachineEntry = StoredDocumentEntry;

export function sanitizeDiagramName(raw: string): string {
  return sanitizeDocumentName(raw, 'state-machine');
}

const smdStore = createBrowserDocumentStore<StateMachineDocument>({
  prefix: SMD_STORAGE_PREFIX,
  defaultName: 'state-machine',
  sanitizeKey: sanitizeDiagramName,
  serialize: (doc, key, savedAt) =>
    exportDocument({
      ...doc,
      meta: {
        ...doc.meta,
        name: key,
        savedAt,
      },
    }),
  parse: (raw) => loadSavedDocument(raw),
});

export function saveStateMachineLayout(
  name: string,
  doc: StateMachineDocument,
  storage?: Storage,
): SavedStateMachineEntry {
  return smdStore.save(name, doc, storage);
}

export function loadStateMachineLayout(name: string, storage?: Storage): StateMachineDocument | null {
  return smdStore.load(name, storage);
}

export function listSavedStateMachines(storage?: Storage): SavedStateMachineEntry[] {
  return smdStore.list(storage);
}

export function deleteSavedStateMachine(name: string, storage?: Storage): void {
  smdStore.remove(name, storage);
}
