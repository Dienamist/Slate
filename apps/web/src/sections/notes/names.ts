/** Path, title and slug helpers for the NOTES section. Pure functions only. */

const NOTES_PREFIX = 'notes/';
const MARKDOWN_FILE = /\.(md|markdown)$/i;

/** Lowercase, a–z0–9 and dashes. Returns "" when the name has no usable characters. */
export function slugify(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function fileName(path: string): string {
  const base = path.slice(path.lastIndexOf('/') + 1);
  return base.replace(MARKDOWN_FILE, '');
}

export function frontmatterTitle(content: string): string | null {
  const match = /^---\s*\r?\n([\s\S]*?)\r?\n---/.exec(content);
  if (!match) return null;
  const block = match[1] ?? '';
  for (const line of block.split(/\r?\n/)) {
    const field = /^\s*title\s*:\s*(.*)$/.exec(line);
    if (!field) continue;
    let value = (field[1] ?? '').trim();
    if (value.length >= 2) {
      const first = value.charAt(0);
      const last = value.charAt(value.length - 1);
      if ((first === '"' && last === '"') || (first === "'" && last === "'")) {
        value = value.slice(1, -1).trim();
      }
    }
    return value === '' ? null : value;
  }
  return null;
}

export function firstHeading(content: string): string | null {
  for (const line of content.split(/\r?\n/)) {
    const heading = /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);
    if (heading) {
      const text = (heading[1] ?? '').trim();
      if (text !== '') return text;
    }
  }
  return null;
}

/** Frontmatter `title:`, else the first Markdown heading, else the file name. */
export function noteTitle(content: string, path: string): string {
  return frontmatterTitle(content) ?? firstHeading(content) ?? fileName(path);
}

/** Only `notes/x.md` and `notes/folder/y.md`; deeper paths are ignored in the list. */
export function isOneLevelNote(path: string): boolean {
  if (!path.startsWith(NOTES_PREFIX)) return false;
  const rel = path.slice(NOTES_PREFIX.length);
  if (!MARKDOWN_FILE.test(rel)) return false;
  const parts = rel.split('/');
  if (parts.length === 1) return parts[0] !== '';
  if (parts.length === 2) return parts[0] !== '' && parts[1] !== '';
  return false;
}

/** The one folder level under `notes/`, or null for a top-level note. */
export function folderOf(path: string): string | null {
  if (!path.startsWith(NOTES_PREFIX)) return null;
  const parts = path.slice(NOTES_PREFIX.length).split('/');
  return parts.length === 2 && parts[0] !== '' ? parts[0] ?? null : null;
}

/** Route segment (relative to /notes/) for a note path, encoded per segment but keeping slashes. */
export function noteRoute(path: string): string {
  const rel = path.startsWith(NOTES_PREFIX) ? path.slice(NOTES_PREFIX.length) : path;
  return rel.split('/').map(encodeURIComponent).join('/');
}
