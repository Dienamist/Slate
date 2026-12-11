import { describe, expect, it } from 'vitest';
import { fileName, firstHeading, folderOf, frontmatterTitle, isOneLevelNote, noteTitle, slugify } from './names';

describe('slugify', () => {
  it('lowercases and turns spaces into single dashes', () => {
    expect(slugify('My First Note!')).toBe('my-first-note');
  });

  it('collapses runs of separators and trims the edges', () => {
    expect(slugify('  A   B -- C  ')).toBe('a-b-c');
  });

  it('strips accents to plain a-z', () => {
    expect(slugify('Café Notes')).toBe('cafe-notes');
  });

  it('keeps digits', () => {
    expect(slugify('2026 Goals')).toBe('2026-goals');
  });

  it('returns an empty string when nothing usable remains', () => {
    expect(slugify('!!!')).toBe('');
  });
});

describe('frontmatterTitle', () => {
  it('reads a plain title field', () => {
    expect(frontmatterTitle('---\ntitle: Planned\n---\n# Other\n')).toBe('Planned');
  });

  it('strips matching quotes', () => {
    expect(frontmatterTitle('---\ntitle: "Quoted"\n---\n')).toBe('Quoted');
  });

  it('returns null when there is no frontmatter', () => {
    expect(frontmatterTitle('# Heading\n')).toBeNull();
  });
});

describe('firstHeading', () => {
  it('finds the first ATX heading', () => {
    expect(firstHeading('intro\n\n## Section two\n# First\n')).toBe('Section two');
  });

  it('returns null when there is no heading', () => {
    expect(firstHeading('just text')).toBeNull();
  });
});

describe('noteTitle', () => {
  it('prefers frontmatter title', () => {
    expect(noteTitle('---\ntitle: Planned\n---\n# Other\n', 'notes/x.md')).toBe('Planned');
  });

  it('falls back to the first heading', () => {
    expect(noteTitle('# Ideas\n\nbody', 'notes/ideas.md')).toBe('Ideas');
  });

  it('falls back to the file name', () => {
    expect(noteTitle('plain text', 'notes/uni/os.md')).toBe('os');
  });
});

describe('fileName', () => {
  it('drops directories and the markdown extension', () => {
    expect(fileName('notes/uni/os.md')).toBe('os');
    expect(fileName('notes/ideas.markdown')).toBe('ideas');
  });
});

describe('isOneLevelNote', () => {
  it('accepts top-level and one-folder notes', () => {
    expect(isOneLevelNote('notes/a.md')).toBe(true);
    expect(isOneLevelNote('notes/folder/b.md')).toBe(true);
  });

  it('rejects deeper paths, other prefixes and non-markdown files', () => {
    expect(isOneLevelNote('notes/folder/deep/c.md')).toBe(false);
    expect(isOneLevelNote('tasks/tasks.md')).toBe(false);
    expect(isOneLevelNote('notes/readme.txt')).toBe(false);
  });
});

describe('folderOf', () => {
  it('returns the folder for one-level notes and null for top-level', () => {
    expect(folderOf('notes/uni/os.md')).toBe('uni');
    expect(folderOf('notes/a.md')).toBeNull();
    expect(folderOf('notes/a/b/c.md')).toBeNull();
  });
});
