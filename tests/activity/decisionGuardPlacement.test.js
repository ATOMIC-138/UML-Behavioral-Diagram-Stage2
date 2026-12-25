import { expect, it } from 'vitest';
import { loadActivityLib } from './loadActivityLib';
import matrix from './guardCases.cjs';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const { counts, expression, guards } = matrix;
const { renderer, geometry, text } = uml.PrettyAD;
const overlaps = (a,b) => a.l < b.r && b.l < a.r && a.t < b.b && b.t < a.b;

function draw(source, mode, context = {}) {
  const input = uml.fromProcessAlgebra(source, context, mode);
  const { doc } = model.prepare(input);
  return model.toDrawing(doc);
}

// Read the exported coordinates, independently of the candidate rectangles.
// Arial advances are deterministic in Node. Browser checks use getBBox instead.
function check(drawing) {
  const prior = structuredClone(drawing);
  const svg = uml.exportSVG(drawing);
  expect(svg).not.toMatch(/NaN|Infinity/);
  const [x,y,w,h] = svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  const groups = value => [...value.matchAll(/<g data-guard-edge="([^"]+)"[^>]*>(.*?)<\/g>/gs)];
  const printed = groups(svg);
  expect(groups(uml.exportSVG(drawing)).map(m=>m[0])).toEqual(printed.map(m=>m[0]));
  expect(drawing).toEqual(prior);
  const source = drawing.edges.filter(e => e.guard);
  expect(source.length).toBeGreaterThan(0);
  expect(printed.map(m=>m[1])).toEqual(source.map(e=>e.id));
  const completed = renderer.complete(drawing);
  const blocked = completed.nodes.map(n => geometry.boxOf(n,false));
  const boxes = [];
  for (const [,id,contents] of printed) {
    const e = source.find(edge=>edge.id===id);
    expect(svg).toContain('data-edge="'+id+'" data-kind="'+e.kind+'" data-source="'+e.source+'" data-target="'+e.target+'"');
    const lines = [...contents.matchAll(/<text x="([^"]+)" y="([^"]+)" font-size="([^"]+)" text-anchor="([^"]+)"[^>]*>(.*?)<\/text>/gs)];
    expect(lines.map(m=>m[5]).join('')).toBe(e.guard.replace(/\r?\n/g,''));
    for (const [,sx,sy,size,anchor,value] of lines) {
      const width = text.textWidth(value, Number(size));
      const left = Number(sx) - (anchor==='middle' ? width/2 : anchor==='end' ? width : 0);
      const box = {id,l:left-2,r:left+width+2,t:Number(sy)-Number(size)-2,b:Number(sy)+6};
      expect(box.l>=x && box.r<=x+w && box.t>=y && box.b<=y+h, id+' clipped').toBe(true);
      expect(blocked.find(b=>overlaps(b,box)),id+' node collision').toBeUndefined();
      expect(boxes.find(b=>b.id!==id && overlaps(b,box)),id+' guard collision').toBeUndefined();
      boxes.push(box);
    }
  }
  return completed;
}

for (const mode of ['smart','structured']) {
  for (const kind of Object.keys(guards)) {
    it.each(counts)(mode+' '+kind+' PA keeps %i outgoing guards distinct', n => {
      const drawing = draw(expression(n,kind),mode);
      const labels = drawing.edges.filter(e=>e.guard).map(e=>e.guard);
      expect(labels).toEqual(Array.from({length:n},(_,i)=>'['+guards[kind][i%guards[kind].length]+']'));
      const result = check(drawing);
      // Open fan-outs have enough room beside their own routes. A leader
      // through the target can make a guard look like an outgoing action label.
      if (kind==='long') {
        for (const edge of result.edges.filter(e=>e.guard)) {
          expect(edge.guardPlacement.leader,edge.id).toBeUndefined();
          expect(edge.guardPlacement.lines).not.toContain(']');
        }
      }
    });
  }
  const branch = '('+expression(5)+')';
  it.each([
    ['nested',branch+' alt [outer,skip] (i6 . C)'],
    ['adjacent',branch+' >> '+branch],
    ['loop','(loop(2,4)[again]: '+branch+')'],
    ['interrupt','([interrupt[i8: i9 . C]]: ((i1 . C) alt [yes,else] (i2 . C)))'],
    ['long actions',branch,{interactions:{i2:'Inspect and approve the complete customer order before dispatch'}}],
    ['object flow and pins',branch,{interactions:{i1:{outputs:['data : Order']},i2:{inputs:['data : Order']}},
      objectFlows:[{from:'i1',to:'i2',fromPin:'data',toPin:'data',name:'transfer'}]}],
    ['large graph',Array(8).fill(branch).join(' >> ')],
  ])(mode+' %s', (name,source,context)=>{
    const drawing=draw(source,mode,context);
    if(name==='loop') expect(drawing.edges.some(e=>e.loopBounds?.max===4)).toBe(true);
    if(name==='interrupt') expect(drawing.edges.some(e=>e.kind==='interrupt')).toBe(true);
    if(name==='object flow and pins') expect(drawing.edges.some(e=>e.kind==='object')).toBe(true);
    check(drawing);
  });
  it(mode+' preserves partition headers, fork and join in the built-in lane example',()=>{
    const sample = uml.examples().find(s=>s.name==='Lanes with decision and parallel work');
    const drawing = draw(sample.pa,mode,sample.context);
    expect(drawing.partitions.length).toBeGreaterThan(1);
    expect(drawing.nodes.some(n=>n.kind==='fork')).toBe(true);
    check(drawing);
  });
  it(mode+' graphical model keeps annotations, multiline guards and shared vertical legs',()=>{
    const drawing=draw(expression(5),mode);
    const outgoing=drawing.edges.filter(e=>e.guard);
    const decision=drawing.nodes.find(n=>n.id===outgoing[0].source);
    decision.decisionInputBehavior='classify(order)';
    const {x,y}=decision;
    drawing.nodes.push({id:'input',kind:'object',label:'Order',x:x+245,y:y-95});
    drawing.edges.push({id:'extra',kind:'object',source:'input',target:decision.id,decisionInput:true,
      label:'«decisionInputFlow»',points:[[x+245,y-75],[x+245,y-40],[x,y-40],[x,y-14]]});
    for (const [i,e] of outgoing.entries()) {
      const target=e.points.at(-1);
      const offset=(i-2)*65;
      e.points=[[x,y+14],[x,y+27],[x+offset,y+27],[x+offset,target[1]-15],[target[0],target[1]-15],target];
    }
    outgoing[0].guard='[庫存不足\nretry]';
    outgoing[1].weight='3';
    outgoing[1].constraint='{batch}';
    outgoing[2].probability=0.25;
    drawing.notes.push({id:'note',x:x+85,y:y+50,text:'Keep clear'});
    const result=check(drawing);
    expect(result.edges.find(e=>e.id==='extra').decisionInput).toBe(true);
    const boxes=result.edges.filter(e=>e.guard).map(e=>e.guardPlacement.box);
    for(const e of result.edges) for(const label of renderer.edgeLabels(e).slice(e.guard?1:0)) {
      const width=text.textWidth(label.text,12);
      const left=label.x-(label.anchor==='end'?width:label.anchor==='middle'?width/2:0);
      expect(boxes.some(b=>overlaps(b,{l:left-2,r:left+width+2,t:label.y-9,b:label.y+9}))).toBe(false);
    }
  });
}

it('respects fixed positions and routes arriving from all four directions',()=>{
  const drawing = draw(expression(4),'structured');
  const outgoing=drawing.edges.filter(e=>e.guard);
  const decision=drawing.nodes.find(n=>n.id===outgoing[0].source);
  const {x,y}=decision;
  for (const [i,[dx,dy]] of [[-1,0],[1,0],[0,1],[0,-1]].entries()) {
    const e=outgoing[i], target=drawing.nodes.find(n=>n.id===e.target);
    const a=target.x-dx*85, b=target.y-dy*55;
    e.points=[[x,y+14],[x,y+25],[a,y+25],[a,b],[target.x-dx*target.w/2,target.y-dy*target.h/2]];
  }
  outgoing[0].guardPosition={x:x-175,y:y-65,anchor:'end'};
  const result=check(drawing);
  expect(renderer.edgeLabels(result.edges.find(e=>e.id===outgoing[0].id))[0]).toMatchObject(outgoing[0].guardPosition);
});

it('places a leader outside a constrained route and includes the complete label in the viewport', () => {
  const drawing = draw(expression(5),'structured');
  const edge = drawing.edges.find(e=>e.guard);
  const x = edge.points[0][0], y = edge.points[0][1];
  drawing.notes.push({id:'wide',x,y,w:1400,h:380,text:'Reserved'});
  const result = check(drawing);
  for (const e of result.edges.filter(e=>e.guard)) {
    expect(e.guardPlacement.leader).toBeDefined();
    expect(overlaps(e.guardPlacement.box,{l:x-700,r:x+700,t:y-190,b:y+190})).toBe(false);
  }
  const svg=renderer.renderSVG(drawing);
  const [left,top,width,height]=svg.match(/viewBox="([^"]+)"/)[1].split(' ').map(Number);
  for (const e of result.edges.filter(e=>e.guard)) {
    const b=e.guardPlacement.box;
    expect(b.l>=left && b.r<=left+width && b.t>=top && b.b<=top+height).toBe(true);
  }
});
