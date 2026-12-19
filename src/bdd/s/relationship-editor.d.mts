import type { Snapshot } from './relationship-engine.mjs';
export function mountRelationshipEditor(root:HTMLElement, initial:Snapshot, options?:{
 onChange?:(snapshot:Snapshot)=>void;
 onCommand?:(command:unknown)=>Snapshot;
 onUndo?:()=>Snapshot;onRedo?:()=>Snapshot;canUndo?:()=>boolean;canRedo?:()=>boolean;
 onSerialize?:()=>string;onRead?:(text:string)=>Snapshot;
 onDeleteRole?:(relationship:Snapshot['records'][number]|undefined,snapshot:Snapshot)=>void;
 onDeleteDefinition?:(impact:unknown,snapshot:Snapshot)=>void;
}):{getSnapshot():Snapshot;replaceSnapshot(next:Snapshot):void;destroy():void};
