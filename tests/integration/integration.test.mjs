import * as B from '../../src/bdd/integration.mjs';
import * as M from '../../src/bdd/structureModel.mjs';
import {readFileSync} from 'node:fs';
import {runTests} from './cases.mjs';
const results=runTests(B,M,JSON.parse(readFileSync(new URL('../../fixtures/integration/station.json',import.meta.url),'utf8')));for(const r of results)console.log((r.pass?"PASS ":"FAIL ")+r.name+(r.error?" — "+r.error:""));if(results.some(r=>!r.pass))process.exitCode=1;
