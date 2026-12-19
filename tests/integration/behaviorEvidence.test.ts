import {describe,it,expect} from 'vitest';
import {collectBehaviorEvidence} from '../../src/ui/mns/behaviorEvidence';
import type {DiagramWorkspaceHandle} from '../../src/shared/diagramContract';
const handle=(context:Record<string,unknown>):DiagramWorkspaceHandle=>({importJsonText(){},fitToView(){},getProcessAlgebra:()=>({name:'Acquisition',source:'i1',context})});
describe('BDD actual upstream interaction adapter',()=>{
 it('preserves distinct workspace IDs, arguments, guard, behavior and return',()=>{
 const context={interactions:{i1:{label:'Sensor.read(7) : sample',guard:'rate > 0',behavior:{reference:'Acquire'}}}};
 const items=collectBehaviorEvidence({sequence:handle(context),activity:handle(context),missing:null});
 expect(items.map(x=>[x.workspace,x.interactionId])).toEqual([['sequence','i1'],['activity','i1']]);
 expect(items[0]).toMatchObject({operation:'read',arguments:['7'],returnValue:'sample',guard:'rate > 0',processName:'Acquisition'});
 });
 it('does not convert an absent context or reserved setting into structure',()=>{expect(collectBehaviorEvidence({sequence:handle({participants:[],options:{}}),missing:null})).toEqual([])});
});
