async () => {
  const {renderSequenceModel, renderModelToSvgString} = await import('/src/sequence/renderer/sequenceSvgRenderer.js');
  const {generateProcessDiagram} = await import('/src/conversion/convertDiagram.ts');
  const {computeInitialLayout} = await import('/src/sequence/layout/layoutEngine.js');
  const {parseImportedJson} = await import('/src/sequence/persistence/storage.js');
  (await import('/src/sequence/features/groupF.js')).installGroupF();
  (await import('/src/sequence/features/groupO.js')).installGroupO();
  const fixture = await (await fetch('/fixtures/rs-order-conversion.smd.json')).json();
  const images = {}, checks = {}, measurements = {};
  const check = (id, ok) => { checks['AT-' + String(id).padStart(2,'0')] = Boolean(ok); };
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg');
  document.body.replaceChildren(svg);
  const base = {lifelines:[{id:'a',label:'Client',x:200},{id:'b',label:'Service',x:520}]};
  const msg = (id,type,y,sender='a',receiver='b') => ({id,type,y,sender,receiver,label:id});
  const draw = (model, name) => {
    const data = renderSequenceModel(svg,model,{interactive:false});
    if (name) {
      images[name] = new XMLSerializer().serializeToString(svg);
      const xml = new DOMParser().parseFromString(renderModelToSvgString(model),'image/svg+xml');
      if (xml.querySelector('parsererror')) throw Error('Invalid standalone SVG '+name);
    }
    return data;
  };
  const line = group => group.querySelector('.dsd-message-line');
  const tip = group => group.querySelector('polygon')?.points[0].x ?? group.querySelector('polyline').points[1].x;
  const dashed = g => line(g).getAttribute('stroke-dasharray') === '6 4';
  const types = {...base,lifelines:[...base.lifelines,{id:'c',label:'Worker',x:785}],messages:[
    msg('call','synchronous',130),msg('signal','asynchronous',178),msg('result','reply',220,'b','a'),
    msg('create','create',270,'b','c'),msg('found','found',320,null,'a'),msg('lost','lost',365,'b',null),
    msg('destroy','destroy',410,'b','c'),msg('asyncSelf','asynchronous',460,'a','a'),
    {...msg('replySelf','reply',515,'b','b'),side:'left'}]};
  const data = draw(types,'notation');
  const m = id => data.messages.get(id);
  check(1,m('call').querySelector('polygon') && !dashed(m('call')));
  check(2,m('signal').querySelector('polyline') && !dashed(m('signal')));
  check(3,dashed(m('result')) && m('result').querySelector('polyline'));
  check(4,tip(m('call'))===520 && tip(m('result'))===200);
  check(5,m('asyncSelf').querySelector('polyline') && !dashed(m('asyncSelf')) && tip(m('asyncSelf'))===200);
  check(6,dashed(m('replySelf')) && tip(m('replySelf'))===520);
  const worker = data.lifelines.get('c').group, header = worker.querySelector('rect').getBBox();
  check(7,dashed(m('create')) && tip(m('create'))===header.x && header.y+header.height/2===270);
  check(8,worker.querySelector('line').y2.baseVal.value===410 && m('destroy').querySelector('.uml-destroy-cross'));
  check(9,['found','lost'].every(id=>m(id).querySelector('circle') && m(id).querySelector('polygon')));
  const colors = root => Array.from(root.querySelectorAll('[stroke],[fill]')).flatMap(n=>['stroke','fill']
    .map(k=>n.getAttribute(k))).filter(v=>v && !/^(none|black|white|#000000|#ffffff|#000|#fff)$/i.test(v));
  const other = colors(svg);
  const bar = {id:'run',lifeline:'b',startY:130,endY:950};
  draw({...base,title:'Execution duration',messages:[msg('start','synchronous',130)],activations:[bar]},'activation');
  const box = svg.querySelector('.uml-activation').getBBox();
  measurements.activation = {bottom:box.y+box.height,canvas:svg.viewBox.baseVal.height};
  check(11,box.y+box.height <= svg.viewBox.baseVal.height-24 &&
    svg.querySelector('[data-lifeline-id="b"] line').y2.baseVal.value>=950);
  const aligned = draw({...base,title:'Calls and replies',messages:[msg('request','synchronous',130),
    msg('nested','synchronous',215,'b','b'),msg('notify','asynchronous',268,'b','a'),
    msg('done','reply',370,'b','a')],activations:[{...bar,endY:370},
      {id:'sub',lifeline:'b',startY:243,endY:307,level:1},
      {id:'client',lifeline:'a',startY:115,endY:390}]},'edges');
  const boxes = [...svg.querySelectorAll('.uml-activation')].map(n=>n.getBBox());
  check(10,boxes.some(b=>b.x===514) && boxes.some(b=>b.x===520));
  const a = id=>aligned.messages.get(id);
  const path = line(a('nested'));
  measurements.edges = [line(a('request')).x1.baseVal.value,tip(a('request')),line(a('done')).x1.baseVal.value,
    tip(a('done')),path.getPointAtLength(0).x,path.getPointAtLength(path.getTotalLength()).x];
  check(12,measurements.edges.join() === '206,514,514,206,526,532');
  const noteModel = {...base,title:'Interaction notes',messages:[msg('request','synchronous',150)],
    notes:[{id:'note',x:590,y:205,width:130,height:45,text:'This is a deliberately long note with enough words to wrap across several lines.'}]};
  draw(noteModel,'note');
  const outline = svg.querySelector('.uml-note path').getBBox();
  const texts = [...svg.querySelectorAll('.uml-note text')].map(t=>t.getBBox());
  measurements.note = {bottom:outline.y+outline.height,textBottom:Math.max(...texts.map(t=>t.y+t.height))};
  check(19,texts.length>1 && texts.every(t=>t.y>=outline.y && t.y+t.height<=outline.y+outline.height &&
    t.x>=outline.x && t.x+t.width<=outline.x+outline.width));
  function generate(source,name) {
    const context=structuredClone(fixture.meta.context);
    if(source.includes('Prepare')) context.definitions={Prepare:{kind:'SD',source:'i1 . C'}};
    const file=generateProcessDiagram({source,name:'Review',context},'sequence').file;
    const model=parseImportedJson(file,computeInitialLayout).model;
    draw(model,name);
    other.push(...colors(svg));
    return Array.from(svg.querySelectorAll('text'),t=>t.textContent);
  }
  const guards = generate('i1 alt[g1,g2] i2 alt[g3] i3','guards');
  measurements.labels = guards;
  check(13,['[g1]','[g2]','[g3]'].every(g=>guards.includes(g) && guards.filter(t=>t.includes(g)).length===1)
    && svg.querySelectorAll('.uml-operand-divider').length===2);
  const seq=generate('i1 seq (i2 par i3)');
  check(14,seq.includes('seq') && seq.includes('par'));
  const loop=generate('(loop(2,4)[ok]: i1 . C)');
  check(15,['loop','(2,4)','[ok]'].every(t=>loop.includes(t)));
  check(16,['ignore','consider'].every(op=>{const t=generate('('+op+'[i1]: i2 . C)');return t.includes(op)&&t.includes('{i1}');}));
  const ref=generate('ref Prepare');
  check(17,['ref','Prepare','Prepare invoice'].every(t=>ref.includes(t)));
  const alt=generate('(ref Prepare) alt (i2 . C)');
  check(18,['alt','ref','Prepare','Prepare invoice','Pack order'].every(t=>alt.includes(t)));
  measurements.nonMonochrome = [...new Set(other)];
  check(20,!other.length);
  return {checks,measurements,images};
}
