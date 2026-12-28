import type { Canvas, Occurrence } from './occurrences';
import type { Library, RecordData } from './model';
import { stableDrawing, type CanvasUpdate } from './activityReassignment';
import { linkedDefinition } from './interaction';
import { triggerLabels } from './condition';
import { same } from '../namedViews/store';
import { writeDefinition } from '../interaction/adapters';
import { stateMachineTransitionAdapter, transitionDefinition } from '../interaction/diagrams';
import { ownedValues } from '../interaction/share';
import { interactionEditorDefinition, saveMessageUse } from '../../sequence/features/interaction/editing';
import { messageOverrides, setMessageOverrides } from '../../sequence/features/interaction/model';
import { isValidLayoutModel, serializeLayout } from '../../sequence/persistence/storage.js';
import { openSavedDocument } from '../../editor/session';
import type { SequenceLayoutModel } from '../../sequence/types';
import type { StateMachineDocument, TransitionEdge } from '../../types/graph';
import { transitionLabelFields } from '../../model/transitionLabelFields';

type Data = Record<string,unknown>;
const object=(v:unknown):Data=>v && typeof v==='object' && !Array.isArray(v)?v as Data:{};
const rows=(v:unknown):RecordData[]=>Array.isArray(v)?v:[];
const guard=(v:unknown)=>typeof v==='string'?v.trim().replace(/^\[(.*)\]$/s,'$1').trim():'';

function patch(canvas:Canvas, entries:Occurrence[], before:Library, after:Library, usageId:string, sharedEdit=false):CanvasUpdate {
  const original=stableDrawing(canvas.drawing);
  let next=structuredClone(original);
  const fail=(reason:string):never=>{throw Error(canvas.location+': '+reason);};
  const old=before.usages.find(u=>u.id===usageId)!;
  const usage=after.usages.find(u=>u.id===usageId)!;
  const oldBehavior=before.interactions.find(r=>r.id===old.interactionId)!;
  const behavior=after.interactions.find(r=>r.id===usage.interactionId)!;
  const oldCondition=before.conditions.find(r=>r.id===old.conditionId);
  const condition=after.conditions.find(r=>r.id===usage.conditionId);
  if(canvas.kind==='sequence') {
    let model=next as unknown as SequenceLayoutModel;
    if(!isValidLayoutModel(model)) fail('Invalid Sequence layout.');
    const context=object(object(next.meta).context);
    const link=object(context.libraryLink);
    const managed=link.libraryId===before.libraryId;
    if(managed && (old.interactionId!==usage.interactionId || !same(oldBehavior,behavior))) {
      // A fragment filter referencing an interaction ID needs a semantic rebuild,
      // since a subset of its sites may be reassigned.
      if(old.interactionId!==usage.interactionId && rows(next.fragments).some(f=>Array.isArray(f.interactions)&&f.interactions.includes(old.interactionId)))
        fail('An interaction-filtered frame needs the native projection editor.');
      const interactions=object(context.interactions);
      const oldEntry=object(writeDefinition(oldBehavior,'sd'));
      const previous=object(interactions[String(old.interactionId)]);
      const target=object(writeDefinition(behavior,'sd'));
      const matches=(entry:Data,expected:Data)=>Object.keys(expected).every(k=>same(entry[k],expected[k]));
      if(!matches(previous,oldEntry) && !(sharedEdit && old.interactionId===usage.interactionId && matches(previous,target))) fail('The cached Sequence definition is stale.');
      const existing=interactions[String(usage.interactionId)];
      if(existing && !matches(object(existing),target) && !(sharedEdit && old.interactionId===usage.interactionId && matches(object(existing),oldEntry))) fail('The replacement Sequence definition is stale.');
      context.interactions={...interactions,[String(usage.interactionId)]:{...object(existing),...target}};
    }
    for(const e of entries) {
      const message=model.messages.find(m=>m.id===e.element);
      if(!message) return fail('Missing Sequence message.');
      if(managed && message.interaction!==old.interactionId) fail('Stale projected Sequence interaction ID.');
      const local=interactionEditorDefinition(model,message,'use');
      if(guard(local.guard)!==guard(oldCondition?.guard) && guard(oldCondition?.guard)!==guard(condition?.guard))
        fail('The Sequence guard has an independent local edit; resolve it first.');
      const linked=linkedDefinition(after,{...local,extra:{...local.extra,librarySiteId:e.id}});
      // A local label override remains local, including inherited default labels.
      const name=local.name===oldBehavior.name ? linked.name : local.name;
      const newGuard=guard(oldCondition?.guard)===guard(condition?.guard)?local.guard:linked.guard;
      // Reuse the native use adapter, not the definition-wide adapter, so sibling
      // messages sharing the old local definition are never silently modified.
      model=saveMessageUse(model,e.element,{...local,name,guard:newGuard,extra:{...local.extra,librarySiteId:e.id}});
      if(managed) {
        const updated=model.messages.find(m=>m.id===e.element)!;
        updated.interaction=String(usage.interactionId);
        // Even an unchanged local label must remain explicit when the default ID changes.
        setMessageOverrides(model,e.element,{...messageOverrides(model,e.element),label:name??null,guard:newGuard??null});
        const ctx=object(object(model.meta).context);
        if(Array.isArray(ctx.messageUsages)) ctx.messageUsages=rows(ctx.messageUsages).map(m=>m.siteId===e.id?{...m,interaction:usage.interactionId}:m);
      }
    }
    next=JSON.parse(serializeLayout(model));
  } else {
    for(const e of entries) {
      const item=rows(next.edges).find(x=>x.id===e.element);
      if(!item) return fail('Missing State Machine transition.');
      const edge={...item,...transitionLabelFields(item)} as unknown as TransitionEdge;
      if(edge.protocolContract) fail('Protocol transition edits require the native editor.');
      const local=transitionDefinition(next as unknown as StateMachineDocument,edge);
      const currentEvents=edge.triggerEvents?.length?triggerLabels(edge.triggerEvents):local.smd?.triggers??[];
      const oldEvents=triggerLabels(oldCondition?.triggers), newEvents=triggerLabels(condition?.triggers);
      if(guard(local.guard)!==guard(oldCondition?.guard) && guard(oldCondition?.guard)!==guard(condition?.guard))
        fail('The State Machine guard has an independent local edit; resolve it first.');
      if(!same(oldEvents,newEvents) && !same(currentEvents,oldEvents)) fail('The State Machine event has an independent local edit.');
      const linked=linkedDefinition(after,{...local,extra:{...local.extra,librarySiteId:e.id}});
      const name=local.name===oldBehavior.name?linked.name:local.name;
      const attrs={...object(local.extra?.attributes),librarySiteId:e.id};
      const def={...local,name,guard:guard(oldCondition?.guard)===guard(condition?.guard)?local.guard:linked.guard,
        smd:{...local.smd,triggers:same(oldEvents,newEvents)?currentEvents:newEvents},
        extra:{...local.extra,attributes:attrs}};
      const updated=stateMachineTransitionAdapter.write(edge,ownedValues(stateMachineTransitionAdapter,def));
      if(!same(oldCondition?.triggers??[],condition?.triggers??[])) {
        const typed=Array.isArray(condition?.triggers)?condition.triggers:[];
        if(typed.length && typed.every(v=>v && typeof v==='object' && ['call','signal','after','at','when','completion'].includes(String(object(v).kind)))) {
          updated.triggerEvents=structuredClone(typed) as TransitionEdge['triggerEvents'];
        } else delete updated.triggerEvents;
      }
      // Old sourceText/augmentedInteraction must not shadow the new effective fields.
      const {augmentedInteraction:_old,...rest}=updated as unknown as Data;
      next.edges=rows(next.edges).map(x=>x.id===e.element?rest:x);
    }
    openSavedDocument(JSON.stringify(next));
    next=JSON.parse(JSON.stringify(next));
  }
  return {key:canvas.key,before:original,after:next};
}

export function planBehaviorUpdates(before:Library,after:Library,usageId:string,entries:Occurrence[],sharedEdit=false) {
  const groups=new Map<Canvas,Occurrence[]>();
  for(const e of entries) {
    const c=e.canvas;
    if(!c || !['sequence','state-machine'].includes(c.kind)) continue;
    // Minimal address-only inspection records have no native snapshot. Production
    // workspaces always export their versioned snapshot.
    if(c.drawing.format===undefined) continue;
    if(c.drawing.format!==(c.kind==='sequence'?'sequence-diagram':'state-machine-diagram'))
      throw Error(c.location+': unsupported native snapshot.');
    groups.set(c,[...(groups.get(c)??[]),e]);
  }
  return [...groups].map(([c,items])=>patch(c,items,before,after,usageId,sharedEdit));
}
