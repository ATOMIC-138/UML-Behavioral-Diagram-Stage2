import type { Library, RecordData } from '../shared/libraries/model';
import { AmbiguousReferences, saveProcessRecord, type PickedReference } from '../shared/libraries/process';

export function saveSharedProcess(library: Library, row: RecordData, picks?: PickedReference[]) {
  try {
    return saveProcessRecord(library, row, false, picks);
  } catch (error) {
    if (!(error instanceof AmbiguousReferences)) throw error;
    if (!window.confirm(error.message + ' Continue?')) throw Error('Save cancelled. Draft retained.');
    return saveProcessRecord(library, row, true, picks);
  }
}
