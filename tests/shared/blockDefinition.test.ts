import { describe, expect, it } from 'vitest';
import {
  addBlock,
  addRelationship,
  blockBox,
  newBlockDefinition,
  readBlockDefinition,
  relationshipEnds,
  removeSelection,
} from '../../src/bdd/model';
import { detectDiagramKind } from '../../src/shared/diagramContract';

describe('manual BDD document', () => {
  it('starts empty and saves manual geometry without auto-layout', () => {
    const empty = newBlockDefinition();
    expect(empty.blocks).toEqual([]);
    expect(empty.relationships).toEqual([]);
    const first = addBlock(empty, { x: 120, y: 100 });
    const second = addBlock(first.doc, { x: 380, y: 200 });
    const linked = addRelationship(second.doc, 'composition', first.block.id, second.block.id);
    expect(detectDiagramKind(empty)).toBe('block-definition');
    expect(readBlockDefinition(JSON.stringify(linked.doc))).toEqual(linked.doc);
    expect(linked.link.source).toBe(first.block.id);
    expect(linked.link.target).toBe(second.block.id);
    expect(empty.blocks).toHaveLength(0);
  });

  it('disconnects a removed block and refuses dangling links in a saved file', () => {
    const first = addBlock(newBlockDefinition(), { x: 0, y: 0 });
    const second = addBlock(first.doc, { x: 250, y: 0 });
    const { doc } = addRelationship(second.doc, 'association', first.block.id, second.block.id);
    expect(() => addRelationship(doc, 'association', second.block.id, first.block.id)).toThrow();
    expect(() => readBlockDefinition(JSON.stringify({ ...doc, blocks: [first.block] }))).toThrow();
    expect(removeSelection(doc, { type: 'block', id: first.block.id })).toMatchObject({
      blocks: [second.block],
      relationships: [],
    });
  });

  it('anchors arrows to block outlines and reserves space for values', () => {
    const { block } = addBlock(newBlockDefinition(), { x: 100, y: 100 });
    const source = blockBox(block);
    const target = { ...source, x: 400 };
    const ends = relationshipEnds(source, target);
    expect(ends?.start).toEqual({ x: source.x + source.width, y: 100 });
    expect(ends?.end).toEqual({ x: target.x, y: 100 });
    const withValues = blockBox({ ...block, values: 'mass: Real\nspeed: Real' });
    expect(withValues.height).toBeGreaterThan(source.height);
  });
});
