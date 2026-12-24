import { it, expect } from 'vitest';
import station from '../../examples/group-c-libraries/LibraryExample.json';
import { projectInput, proposeReferences } from '../../src/activity/sharedSync';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { loadActivityLib } from './loadActivityLib';
const uml=loadActivityLib('uml-bridge.js');
const generate=(lib,id)=>generateActivityProjection(projectInput(lib,id),'smart',uml);
it('isolates editor changes, publishes only process references and rejects stale writes',()=>{
  const lib=structuredClone(station);
  lib.processes.push({id:'P3',name:'Ship',expression:'iShip . C',references:[]});
  const {input}=generate(lib,'P1');
  const {context}=projectInput(lib,'P1');
  expect(()=>proposeReferences(input,context,lib)).toThrow(/No process/);
  Object.assign(input.nodes.find(n=>n.ref),{ref:'Ship',targetProcessId:'P3'});
  const result=proposeReferences(input,context,lib);
  expect(result.processes[0].expression).toBe('ref Ship');
  expect(result.interactions).toEqual(lib.interactions);
  expect(lib.processes[0].expression).toBe('ref Acquire');
  expect(()=>proposeReferences(input,context,result)).toThrow(/changed/);
});
it('detects missing processes and keeps occurrence values private',()=>{
  expect(()=>projectInput(station,'unknown')).toThrow();
  const {input}=generate(station,'P2');
  input.nodes.find(n=>n.usageId==='S1').invocation.arguments=['new'];
  expect(input.nodes.find(n=>n.usageId==='S3').invocation.arguments).toBeUndefined();
});
