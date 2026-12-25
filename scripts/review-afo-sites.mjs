import { createServer } from 'vite';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { officialInput } from '../fixtures/afo/officialLibrary.js';

const { algebra:source, model } = officialInput();
const start = {kind:'message',id:'s2',end:'send'};
const end = {kind:'message',id:'s3',end:'receive'};
const records = [
  {kind:'ordering',id:'order',targets:[start,end]},
  {kind:'gate',id:'formal',role:'formal',name:'read',side:'left',targets:[start]},
  {kind:'gate',id:'actual',role:'actual',name:'read',side:'right',
    scope:{kind:'frame',id:'parallel'},targets:[end,{kind:'gate',id:'formal'}]},
  {kind:'durationObservation',id:'interval',name:'elapsed',targets:[start,end]},
];
const input = {name:'Site verification',source,context:{...model,
  frameSites:[{id:'parallel',start:8,end:17,token:'i1 par i2'}],
  coregions:[{id:'region',lifelineId:'a',events:['s1','s2'].map(usageId=>({usageId,end:'send'}))}],
  afo:{records}}};
const report = {input,results:[]};
for (const root of process.argv.slice(2)) {
  const server = await createServer({root,configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,watch:null},appType:'custom'});
  try {
    const load = file=>server.ssrLoadModule('/src/conversion/'+file+'.ts');
    const { checkProcessDocument, diagramCheckOptions } = await load('processDocument');
    const { generateProcessDiagram } = await load('convertDiagram');
    const {compatible,diagnostics} = checkProcessDocument(source,'SD',diagramCheckOptions(input));
    const revision = root === '.' ? 'response' :
      execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
    const row = {revision,compatible,diagnostics};
    report.results.push(row);
    try {
      const output=JSON.parse(generateProcessDiagram(structuredClone(input),'sequence').file);
      row.messages=output.messages.map(m=>m.id);
      row.records=output.meta.afo?.records.filter(r=>records.some(item=>item.id===r.id));
      row.coregions=output.meta.context.coregions;
    } catch (e) { row.error=e.message; }
    if(root==='.') {
      assert.deepEqual(row.messages,['s1','s2','s3']);
      assert.deepEqual(row.records,records);
      assert.deepEqual(row.coregions,input.context.coregions);
    }
    console.log(row.revision,compatible,row.error ?? row.messages);
  } finally { await server.close(); }
}
fs.writeFileSync('fixtures/afo/review/sites.json',JSON.stringify(report,null,2)+'\n');
