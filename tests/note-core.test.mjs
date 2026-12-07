import test from 'node:test';
import assert from 'node:assert/strict';
import {
  words,
  tagsFromText,
  validateNote,
  rankNotes,
  filterNotes,
  parseImportedNotes
} from '../note-core.mjs';

const base = {
  id: 'one',
  title: 'Final project deadline',
  content: 'CSC 193A project due December 11',
  category: 'Fact',
  tags: ['school'],
  pinned: false,
  createdAt: '2026-12-02T12:00:00.000Z',
  updatedAt: '2026-12-02T12:00:00.000Z'
};

test('normalizes and removes stop words in search', () => {
  assert.deepEqual(words('What are the Projects?'), ['project']);
});

test('parses unique tags', () => {
  assert.deepEqual(tagsFromText('School, web, school'), ['school', 'web']);
});

test('validates note and rejects empty content', () => {
  assert.equal(validateNote(base).title, base.title);
  assert.equal(validateNote({ ...base, content: '  ' }), null);
});

test('ranks relevant note first', () => {
  const list = [
    base,
    {
      ...base,
      id: 'two',
      title: 'Favorite snack',
      content: 'I like strawberries',
      tags: ['food']
    }
  ];

  assert.equal(
    rankNotes(list, 'When is the project deadline?')[0].note.id,
    'one'
  );
});

test('no match returns empty set', () => {
  assert.equal(rankNotes([base], 'unicorn').length, 0);
});

test('category and text filtering', () => {
  assert.equal(filterNotes([base], 'deadline', 'Fact').length, 1);
});

test('rejects invalid import objects', () => {
  assert.throws(() => parseImportedNotes('{"bad":true}'));
});

test('imports saved format', () => {
  assert.equal(
    parseImportedNotes(JSON.stringify({ version: 1, notes: [base] })).length,
    1
  );
});

test("imports the new notes backup format", () => {
  assert.equal(
    parseImportedNotes(
      JSON.stringify({ version: 1, notes: [base] })
    ).length,
    1
  );
});
