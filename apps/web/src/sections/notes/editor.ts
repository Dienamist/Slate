import { defaultKeymap, history, historyKeymap } from '@codemirror/commands';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { syntaxTree } from '@codemirror/language';
import { EditorState, type Range } from '@codemirror/state';
import {
  Decoration,
  EditorView,
  ViewPlugin,
  WidgetType,
  drawSelection,
  keymap,
  type DecorationSet,
  type ViewUpdate,
} from '@codemirror/view';
import { sound } from '@slate/ui';

/**
 * CodeMirror 6 setup for the NOTES editor (SPEC §5.5). Markdown, line wrapping,
 * undo/redo and a live-preview decoration layer. Colours come only from the
 * Paper Kit CSS variables.
 */
const slateTheme = EditorView.theme(
  {
    '&': {
      color: 'var(--ink)',
      backgroundColor: 'var(--paper)',
      fontFamily: 'var(--font-body)',
      fontSize: '1rem',
      height: '100%',
    },
    '.cm-scroller': {
      fontFamily: 'var(--font-body)',
      lineHeight: '1.6',
      overflowY: 'auto',
    },
    '.cm-content': {
      fontFamily: 'var(--font-body)',
      fontSize: '1rem',
      lineHeight: '1.6',
      padding: 'var(--space-4) 0',
      caretColor: 'var(--ink)',
    },
    '.cm-line': {
      padding: '0 var(--space-4)',
    },
    '.cm-cursor, .cm-dropCursor': {
      borderLeft: '2px solid var(--ink)',
    },
    '&.cm-focused': {
      outline: 'none',
    },
    '.cm-selectionBackground': {
      backgroundColor: 'var(--ink-3)',
    },
    '&.cm-focused .cm-selectionBackground': {
      backgroundColor: 'var(--ink-3)',
    },
    '&.cm-focused .cm-selectionLayer .cm-selectionBackground': {
      backgroundColor: 'var(--ink-3)',
    },
    '.cm-content ::selection': {
      backgroundColor: 'var(--ink-3)',
      color: 'var(--paper)',
    },
    '.cm-activeLine': {
      backgroundColor: 'transparent',
    },
    '.cm-gutters': {
      display: 'none',
    },
    '.cm-placeholder': {
      color: 'var(--ink-3)',
    },
  },
  { dark: false },
);

function headingClass(name: string): string | null {
  switch (name) {
    case 'ATXHeading1':
    case 'SetextHeading1':
      return 'nt-cm-h1';
    case 'ATXHeading2':
    case 'SetextHeading2':
      return 'nt-cm-h2';
    case 'ATXHeading3':
      return 'nt-cm-h3';
    default:
      return null;
  }
}

function activeLines(state: EditorState): Set<number> {
  const lines = new Set<number>();
  for (const range of state.selection.ranges) {
    const first = state.doc.lineAt(range.from).number;
    const last = state.doc.lineAt(range.to).number;
    for (let line = first; line <= last; line += 1) lines.add(line);
  }
  return lines;
}

class TaskCheckbox extends WidgetType {
  constructor(readonly checked: boolean) {
    super();
  }

  override eq(other: WidgetType): boolean {
    return other instanceof TaskCheckbox && other.checked === this.checked;
  }

  override toDOM(view: EditorView): HTMLElement {
    const box = document.createElement('span');
    box.className = this.checked ? 'nt-cm-task nt-cm-task--checked' : 'nt-cm-task';
    box.setAttribute('role', 'checkbox');
    box.setAttribute('aria-checked', String(this.checked));
    box.setAttribute('aria-label', this.checked ? 'Mark not done' : 'Mark done');
    box.tabIndex = 0;

    const toggle = (event: Event): void => {
      event.preventDefault();
      let pos: number;
      try {
        pos = view.posAtDOM(box);
      } catch {
        return;
      }
      if (pos < 0 || pos + 3 > view.state.doc.length) return;
      const current = view.state.doc.sliceString(pos, pos + 3);
      if (!/^\[[ xX]\]$/.test(current)) return;
      const next = /\[[xX]\]/.test(current) ? '[ ]' : '[x]';
      view.dispatch({
        changes: { from: pos, to: pos + 3, insert: next },
        userEvent: 'input.task',
      });
    };

    box.addEventListener('click', toggle);
    box.addEventListener('keydown', (event: KeyboardEvent) => {
      if (event.key === ' ' || event.key === 'Enter') toggle(event);
    });
    return box;
  }
}

function buildDecorations(view: EditorView): DecorationSet {
  const { state } = view;
  const active = activeLines(state);
  const isActive = (pos: number): boolean => active.has(state.doc.lineAt(pos).number);
  const ranges: Range<Decoration>[] = [];
  const lineKeys = new Set<string>();

  const addLine = (from: number, className: string): void => {
    const key = `${from}:${className}`;
    if (lineKeys.has(key)) return;
    lineKeys.add(key);
    ranges.push(Decoration.line({ class: className }).range(from));
  };

  for (const visible of view.visibleRanges) {
    syntaxTree(state).iterate({
      from: visible.from,
      to: visible.to,
      enter: (node) => {
        const heading = headingClass(node.name);
        if (heading) {
          addLine(state.doc.lineAt(node.from).from, heading);
          return;
        }
        switch (node.name) {
          case 'StrongEmphasis':
            ranges.push(Decoration.mark({ class: 'nt-cm-strong' }).range(node.from, node.to));
            break;
          case 'Emphasis':
            ranges.push(Decoration.mark({ class: 'nt-cm-em' }).range(node.from, node.to));
            break;
          case 'InlineCode':
            ranges.push(Decoration.mark({ class: 'nt-cm-code' }).range(node.from, node.to));
            break;
          case 'Link':
            ranges.push(Decoration.mark({ class: 'nt-cm-link' }).range(node.from, node.to));
            break;
          case 'TaskMarker': {
            const checked = /\[[xX]\]/.test(state.doc.sliceString(node.from, node.to));
            ranges.push(Decoration.replace({ widget: new TaskCheckbox(checked) }).range(node.from, node.to));
            break;
          }
          case 'HeaderMark':
          case 'EmphasisMark':
          case 'CodeMark':
          case 'LinkMark':
          case 'URL':
            if (!isActive(node.from)) ranges.push(Decoration.replace({}).range(node.from, node.to));
            break;
          case 'FencedCode': {
            const last = Math.min(node.to, visible.to);
            const firstLine = state.doc.lineAt(node.from).number;
            const lastLine = state.doc.lineAt(last).number;
            for (let line = firstLine; line <= lastLine; line += 1) {
              addLine(state.doc.line(line).from, 'nt-cm-codeblock');
            }
            break;
          }
        }
      },
    });
  }

  return Decoration.set(ranges, true);
}

const livePreview = ViewPlugin.fromClass(
  class {
    decorations: DecorationSet;

    constructor(view: EditorView) {
      this.decorations = buildDecorations(view);
    }

    update(update: ViewUpdate): void {
      if (update.docChanged || update.selectionSet || update.viewportChanged) {
        this.decorations = buildDecorations(update.view);
      }
    }
  },
  { decorations: (plugin) => plugin.decorations },
);

export interface CreateEditorOptions {
  parent: HTMLElement;
  doc: string;
  /** Called for user-originated document changes (typing, undo, checkbox toggles). */
  onUserChange(view: EditorView): void;
}

export function createEditorView({ parent, doc, onUserChange }: CreateEditorOptions): EditorView {
  return new EditorView({
    parent,
    state: EditorState.create({
      doc,
      extensions: [
        markdown({ base: markdownLanguage }),
        history(),
        drawSelection(),
        EditorView.lineWrapping,
        EditorView.contentAttributes.of({ 'aria-label': 'Note' }),
        keymap.of([...defaultKeymap, ...historyKeymap]),
        slateTheme,
        livePreview,
        EditorView.updateListener.of((update) => {
          const user = update.transactions.some((tr) => tr.docChanged && !tr.isUserEvent('external'));
          if (!user) return;
          sound.play('key');
          onUserChange(update.view);
        }),
      ],
    }),
  });
}
