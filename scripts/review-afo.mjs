import {createServer} from 'vite'
import fs from 'node:fs'
const [root='.',output='review.json']=process.argv.slice(2)
const server=await createServer({root,configFile:false,optimizeDeps:{noDiscovery:true,include:[]},server:{middlewareMode:true,watch:null},appType:'custom'})
try {
const load=name=>server.ssrLoadModule('/src/conversion/'+name+'.ts')
const {generateProcessDiagram}=await load('convertDiagram')
const {checkProcessDocument,diagramCheckOptions}=await load('processDocument')
const {readProcessAlgebra}=await load('source')
const project=readProcessAlgebra('Order preparation',JSON.parse(fs.readFileSync(root+'/fixtures/rs-order-conversion.smd.json')).meta)
const cases=['i1','i1 >> i2 >> i3','i1 . i2 . C','i1 alt[g1,g2] i2','i1 alt[g1,g2] i2 alt[g3] i3','i1 seq (i2 par i3)','(loop(2,4)[ok]: i1 . C)','(opt[ok]: i1 . C)','(ignore[i1]: i2 . C)','(["Check"]: i1 . C)','([expansion[parallel]]: i1 . C)','([interrupt[i2:i3 . C]]: i1 . C)','entry(i1 >> i2 : i3 . C)','pseudo(deepH:i1 . C)','ref Prepare','i1 alt i2 >> i3','(ref Prepare) alt (i2 . C)']
const results=cases.map((source,i)=>{
 const p={...project,source,context:{...project.context,...(source.includes('Prepare')?{definitions:{Prepare:{kind:'SD',source:'i1 . C'}}}:{})}}
 const {compatible,diagnostics}=checkProcessDocument(source,'SD',diagramCheckOptions(p))
 const row={source,compatible,diagnostics}
 try{
 const model=JSON.parse(generateProcessDiagram(p,'sequence').file)
 console.log(i+1,compatible,model.fragments?.map(f=>f.type),model.messages.map(m=>m.interaction))
 return {...row,model}
 }catch(e){console.log(i+1,compatible,e.message.slice(0,95));return {...row,error:e.message}}
})
fs.writeFileSync(output,JSON.stringify(results,null,2)+'\n')
}finally{await server.close()}
