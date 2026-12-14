// Owner: I3. Vite publishes the services before the Activity classic scripts run.
import { stageActivityEdit } from './model';
import { validateNative } from './rules';
import { projectActivityView } from './view';

export interface ActivityHierarchyBridgeV1 {
  readonly protocolVersion: 1;
  readonly status: 'ready';
  readonly stageEdit: typeof stageActivityEdit;
  readonly validate: typeof validateNative;
  readonly projectView: typeof projectActivityView;
}

declare global {
  interface Window {
    AFIActivityHierarchy?: ActivityHierarchyBridgeV1;
  }
}

export const activityHierarchyBridge: ActivityHierarchyBridgeV1 = Object.freeze({
  protocolVersion: 1,
  status: 'ready',
  stageEdit: stageActivityEdit,
  validate: validateNative,
  projectView: projectActivityView,
});

export function publishActivityHierarchyBridge(host: Pick<Window, 'AFIActivityHierarchy'>): void {
  // An already loaded bridge keeps its identity when an editor is reopened.
  if (host.AFIActivityHierarchy === undefined) {
    Object.defineProperty(host, 'AFIActivityHierarchy', { value: activityHierarchyBridge, configurable: true });
  }
}
