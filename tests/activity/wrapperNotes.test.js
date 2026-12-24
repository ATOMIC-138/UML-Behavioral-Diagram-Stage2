import { expect, it } from 'vitest';
import { convertDiagram, generateProcessDiagram } from '../../src/conversion/convertDiagram';
import { generateActivityProjection } from '../../src/activity/semanticIntegration';
import { editData } from '../../src/activity/semanticData';
import { freshActivity, restoreActivity, saveActivity } from '../../src/activity/semanticPersistence';
import { loadActivityLib } from './loadActivityLib';

const uml = loadActivityLib('uml-bridge.js');
const model = loadActivityLib('model.js');
const project = {
  name: 'Wrapper',
  source: 'System = (guard[i < 3], pre["i = 0"] post["i++"], name[Calculate]) . C',
  context: {},
};

it.each(['conversion', 'inspector'])('keeps wrapper and user comments through %s', route => {
  const raw = JSON.parse(convertDiagram(project, 'state-machine', 'activity').file);
  const { input, projection } = route === 'conversion' ? { input: raw, projection: restoreActivity(raw, uml) } :
    generateActivityProjection(project, 'smart', uml, {
      sharedNamedPreview: () => JSON.parse(generateProcessDiagram(project, 'activity').file),
    });
  expect(projection.path).toBe('data');
  const { doc } = model.prepare(input);
  const action = doc.nodes.find(n => n.label === 'Calculate');
  const automatic = { id: 'note-' + action.id, attachTo: action.id, text: 'pre: i = 0\npost: i++' };
  expect(doc.notes).toMatchObject([automatic]);
  expect(doc.edges.some(e => e.to === action.id && e.label === 'i < 3')).toBe(true);
  model.addNote(doc, { text: 'Manual', attachTo: action.id });
  model.addNote(doc, { text: 'Independent' });
  const edited = editData(projection, doc);
  const saved = JSON.parse(JSON.stringify(saveActivity(model.serialize(doc), edited)));
  const restored = restoreActivity(saved, uml);
  for (const mode of ['smart', 'structured']) {
    const rebuilt = model.prepare(freshActivity(restored, mode, uml)).doc;
    expect(editData(restored, rebuilt).graph).toEqual(edited.graph);
    const [auto, manual, free] = rebuilt.notes;
    expect(auto).toMatchObject(automatic);
    expect(manual.y).toBeGreaterThanOrEqual(auto.y + auto.height);
    expect(free.attachTo).toBeUndefined();
    const svg = uml.exportSVG(model.toDrawing(rebuilt), mode);
    for (const text of ['pre: i = 0', 'post: i++', 'Manual', 'Independent']) expect(svg).toContain(text);
  }
  saved.activityData.graph.notes[0].attachTo = saved.notes[0].attachTo = 'missing';
  expect(() => restoreActivity(saved, uml)).toThrow(/attachment/);
});
