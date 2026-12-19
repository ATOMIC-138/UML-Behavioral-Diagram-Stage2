import {readInteractionLibrary} from '../../shared/interaction/library';
// The application already exposes process-algebra contexts via workspace handles.
// Keep IDs namespaced by workspace; a missing context is not a declaration.
import type {DiagramWorkspaceHandle} from '../../shared/diagramContract';
export function collectBehaviorEvidence(workspaces: Record<string, DiagramWorkspaceHandle | null>){
 return Object.entries(workspaces).flatMap(([workspace,handle])=>{
  const p=handle?.getProcessAlgebra?.();
  if(!p)return [];
  return Object.values(readInteractionLibrary(p.context)).map(d=>({
   workspace,interactionId:d.id,processName:p.name,name:d.name??d.id,
   ...(d.operation?{operation:d.operation}:{}),arguments:d.arguments??[],
   ...(d.returnValue!==undefined?{returnValue:d.returnValue}:{}),
   ...(d.signature?{signature:d.signature}:{}),...(d.guard?{guard:d.guard}:{}),
   ...(d.behavior?{behavior:d.behavior}:{}),...(d.callee!==undefined?{callee:d.callee}:{}),
   ...(d.caller!==undefined?{caller:d.caller}:{})
  }));
 });
}
