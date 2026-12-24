const {chromium}=require(process.env.PLAYWRIGHT_PATH||'playwright');
const assert=require('node:assert/strict');
const path=require('node:path');
const fs=require('node:fs');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROME_PATH,headless:true});
  const page=await browser.newPage({viewport:{width:1500,height:1000}});
  const output=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'ghip5-'));
  console.log(output);
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('dialog',d=>d.accept());
  page.setDefaultTimeout(5000);
  const text=t=>page.getByText(t,{exact:true}).first().click();
  const ad=page.locator('.activity-workspace');
  const click=s=>ad.locator(s).first().click();
  const capture=name=>page.screenshot({path:path.join(output,name+'.png')});
  const pa=()=>click('[data-action=process-algebra]');
  const read=async id=>{
    await pa();
    await ad.locator('#ad-library').selectOption(id);
    await click('#ad-read');
    const p=JSON.parse(await ad.locator('#pa-context').inputValue());
    assert.equal(p.processId,id);
    await click('#pa-load');
    assert.equal(await ad.locator('#pa-error').textContent(),'');
  };
  try {
    await page.goto(process.env.GHIP_ACTIVITY_URL);
    await text('Activity Diagram');
    await text('Shared Libraries');
    await text('Preview Station example');
    await text('Commit import');
    await text('Shared Libraries');
    await read('P2');
    await ad.locator('#canvas [data-id=n2]').first().waitFor();
    await capture('project');
    await read('P1');
    await click('#canvas .node-hit[data-id=n1]');
    await click('[data-cmd=open-process]');
    assert.equal(await page.locator('dialog[open] img').getAttribute('alt'),'Acquire');
    await capture('navigation');
    await text('返回');
    assert.deepEqual(errors,[]);
    console.log('PASS project import and navigation');
  } catch(e) { await capture('failure'); console.log(errors,e.message); process.exitCode=1; }
  finally { await browser.close(); }
})();
