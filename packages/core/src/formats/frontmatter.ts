/** Split a Markdown file into its raw frontmatter block and body. Keeps bytes exactly. */
export interface Split {
  /** Raw YAML between the fences (no fences), or null when there is no frontmatter. */
  yaml: string | null;
  /** Everything after the closing fence line (or the whole file). */
  body: string;
  /** Line ending used by the fences, so we can write the same back. */
  eol: '\n' | '\r\n';
}

const FM = /^---(\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/;

export function splitFrontmatter(text: string): Split {
  const m = FM.exec(text);
  if (!m) return { yaml: null, body: text, eol: text.includes('\r\n') ? '\r\n' : '\n' };
  return { yaml: m[2] ?? '', body: text.slice(m[0].length), eol: m[1] === '\r\n' ? '\r\n' : '\n' };
}

export function joinFrontmatter(yaml: string, body: string, eol: '\n' | '\r\n' = '\n'): string {
  return `---${eol}${yaml}${eol}---${eol}${body}`;
}

/** YAML scalar for flow-style output: plain when safe, otherwise double-quoted (JSON is valid YAML). */
export function yamlScalar(v: string | number | boolean | null): string {
  if (v === null) return 'null';
  if (typeof v !== 'string') return String(v);
  const plainSafe = /^[A-Za-z_][A-Za-z0-9 _.%+/-]*$/.test(v) && !/^(true|false|null|yes|no|on|off|~)$/i.test(v) && !/\s$/.test(v);
  return plainSafe ? v : JSON.stringify(v);
}
