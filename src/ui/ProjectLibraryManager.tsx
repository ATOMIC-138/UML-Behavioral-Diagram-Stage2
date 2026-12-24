import { useOptionalStructure } from './mns/structureContext';
import * as structureModel from '../bdd/integration.mjs';
import type { RecordData } from '../shared/libraries/model';
import { LibraryManager } from './LibraryManager';

const families = ['packages', 'definitions', 'features', 'relationships'] as const;

export function ProjectLibraryManager(props: Parameters<typeof LibraryManager>[0]) {
  const structure = useOptionalStructure();
  const snapshot = structure?.lib;
  const live = families.flatMap(family => ((snapshot?.[family] ?? []) as RecordData[])
    .map(row => ({ ...row, recordFamily: family })));
  const library = {
    ...props.library,
    structure: snapshot
      ? [...props.library.structure.filter(row => !row.recordFamily), ...live] : props.library.structure,
  };
  return <LibraryManager {...props} library={library} onChange={updated => {
    if (structure && JSON.stringify(library.structure) !== JSON.stringify(updated.structure)) {
      const base = structure.current() ?? { format: 'block-definition-diagram', version: 2, views: [] };
      const mapped = Object.fromEntries(families.map(family => [family, updated.structure
        .filter(row => row.recordFamily === family || (!row.recordFamily && family === 'definitions'))
        .map(({ recordFamily: _family, ...row }) => row)]));
      const next = structureModel.read(JSON.stringify({ ...base, ...mapped }));
      if (structure.current()) structure.commit(next);
      else structure.load(next);
      props.onChange({ ...updated, structure: [] });
    } else {
      props.onChange({ ...updated, structure: props.library.structure });
    }
  }} />;
}
