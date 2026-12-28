import { createContext } from 'react';
import type { Library } from '../shared/libraries/model';

export const SharedLibraryContext = createContext<{
  library: Library;
  onChange: (library: Library) => void;
  onSharedDefinitionEdit?: (kind: "interactions" | "conditions", id: string, library: Library) => void;
} | null>(null);
