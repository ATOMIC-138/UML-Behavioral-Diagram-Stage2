import {readFileSync} from 'node:fs';
import {expect, it} from 'vitest';
import {loadActivityLib} from './loadActivityLib';
import {restoreActivity, saveActivity, freshActivity} from '../../src/activity/semanticPersistence';
import {verifyActivityPreview} from '../../src/activity/semanticIntegration';

const engine = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');

// Use real snapshots from the common base and both independent deliveries.
it.each(['scenario-d/d-before','scenario-d/d-after','action-semantics/actions-reopen','streaming-flow-rates/edited'])(
  'preserves pre-integration layout %s through save and both projections', name => {
    const original = JSON.parse(readFileSync('docs/ghip/'+name+'.json','utf8'));
    const projection = restoreActivity(original,engine);
    expect(projection).toBeTruthy();
    const {doc} = model.prepare(original);
    const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc),projection)));
    const key = original.activityData ? 'activityData' : 'activitySemantic';
    expect(saved[key]).toEqual(original[key]);
    const reopened = restoreActivity(saved,engine);
    for (const mode of ['smart','structured']) {
      const next = model.prepare(freshActivity(reopened,mode,engine)).doc;
      verifyActivityPreview(next,reopened);
      expect(next.nodes.map(n => n.id).sort()).toEqual(original.nodes.map(n => n.id).sort());
    }
  });
