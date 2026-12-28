import { describe, it, expect } from 'vitest';
import { readLibraryDraftWorkspace, snapshotLibraryDraftWorkspace, type LibraryDraft } from '../../src/shared/libraries/libraryDraftWorkspace';

describe('project-local library manager draft workspace', () => {
  it('restores raw incomplete text without publishing, including stale and new drafts', () => {
    const original = new Map<string, LibraryDraft>([
      ['["conditions","C1"]', { kind: 'conditions', id: 'C1', text: '{"unfinished":', original: '{"id":"C1"}', stale: true }],
      ['new-draft', { kind: 'interactions', id: null, text: '{invalid' }],
    ]);
    const saved = JSON.parse(JSON.stringify(snapshotLibraryDraftWorkspace(original)));
    const result = readLibraryDraftWorkspace(saved);
    expect(result).toEqual(original);
    result.get('new-draft')!.text = 'changed';
    expect(original.get('new-draft')!.text).toBe('{invalid');
  });
  it('allows older projects without a draft workspace and an explicit empty workspace', () => {
    expect(readLibraryDraftWorkspace(undefined).size).toBe(0);
    expect(readLibraryDraftWorkspace({ version: 1, drafts: [] }).size).toBe(0);
  });
  it('rejects malformed containers, duplicate keys and mismatched saved record IDs', () => {
    const valid = { key: '["conditions","C1"]', draft: { kind: 'conditions', id: 'C1', text: '', original: '{}' } };
    for (const invalid of [
      null, { version: 2, drafts: [] }, { version: 1, drafts: [valid, valid] },
      { version: 1, drafts: [{ ...valid, key: 'other' }] },
      { version: 1, drafts: [{ ...valid, draft: { ...valid.draft, kind: 'unknown' } }] },
      { version: 1, drafts: [{ ...valid, draft: { ...valid.draft, text: {} } }] },
    ]) expect(() => readLibraryDraftWorkspace(invalid)).toThrow(/Invalid library manager draft/);
  });
});
