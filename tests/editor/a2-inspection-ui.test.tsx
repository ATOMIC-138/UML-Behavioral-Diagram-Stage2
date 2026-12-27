import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { BehaviorContextMenu } from '../../src/ui/BehaviorContextMenu';
import { TransitionInspectionLabels } from '../../src/editor/TransitionInspectionLabels';
import type { TransitionEdge } from '../../src/types/graph';
import { renameInteraction } from '../../src/editor/behaviorMenuModel';
import { openExternalGraph } from '../../src/editor/session';
import { backend } from '../../src/editor/backend';

const edge: TransitionEdge={id:'use',source:'s1',target:'s2',waypoints:[],interaction:{
  condition:{triggers:['start'],localGuard:'ready'},wrapper:{precode:'begin()',postcode:'end()'},behavior:{name:'Read',paRef:'Shared'},
}};
const handlers={onRename:()=>{},onClose:()=>{},onOpenReference:()=>{}};

it('embedded inspection renders the same four structured fields as hover and exposes a reference button',()=>{
  const menu=renderToStaticMarkup(<BehaviorContextMenu edge={edge} embedded {...handlers}/>);
  const hover=renderToStaticMarkup(<svg><TransitionInspectionLabels interaction={edge.interaction!} points={[{x:0,y:0},{x:100,y:0}]} nodes={[]}/></svg>);
  for(const value of ['Precode','Name','Behavior','Postcode','begin()','Read','ref Shared','end()']){
    expect(menu).toContain(value);expect(hover).toContain(value);
  }
  expect(menu).toMatch(/<button[^>]*>ref Shared<\/button>/);
  expect(menu).toContain('behavior-menu-embedded');
  expect(hover).toContain('Trigger: start');expect(hover).toContain('Guard: ready');
});

it('signature is selectable text, not a navigation button; absent fields are dashes',()=>{
  const markup=renderToStaticMarkup(<BehaviorContextMenu edge={{...edge,interaction:{
    condition:{triggers:[]},wrapper:{},behavior:{signature:'Order.validate()'},
  }}} position={{x:10,y:15}} {...handlers}/>);
  expect(markup).toMatch(/<dd>Order.validate\(\)<\/dd>/);
  expect(markup.match(/<dd>-<\/dd>/g)).toHaveLength(3);
  expect(markup).not.toMatch(/<button[^>]*>Order.validate/);
});

it('renaming one use preserves reference identity and the independent sibling through save/reopen',()=>{
  const doc=openExternalGraph({nodes:[{id:'s1'},{id:'s2'},{id:'s3'}],edges:[edge,{...edge,id:'sibling',source:'s2',target:'s3'}]}).doc;
  const edited=backend.loadSavedDocument(backend.exportDocument(renameInteraction(doc,'use','New name')));
  expect(edited.edges.map(e=>e.id)).toEqual(['use','sibling']);
  expect(edited.edges[0].interaction?.behavior).toEqual({name:'New name',paRef:'Shared'});
  expect(edited.edges[1].interaction?.behavior).toEqual({name:'Read',paRef:'Shared'});
  expect(edited.edges[0].interaction?.wrapper).toEqual(edge.interaction?.wrapper);
});
