import { Button, Modal, Select, TextInput } from '@slate/ui';
import { useMemo, useState } from 'react';
import { useFile, useFileList, writeFile } from '../../data/hooks';
import { navigate } from '../../router';
import { fileName, folderOf, isOneLevelNote, noteRoute, noteTitle, slugify } from './names';

const TOP_LEVEL = 'Top level';
const NEW_FOLDER = 'New folder…';

function NoteRow({ path }: { path: string }) {
  const { content } = useFile(path);
  const title = content !== null ? noteTitle(content, path) : fileName(path);
  return (
    <li>
      <button type="button" className="nt-row" onClick={() => navigate(`/notes/${noteRoute(path)}`)}>
        <span className="nt-row-title">{title}</span>
        <span className="nt-row-path">{path}</span>
      </button>
    </li>
  );
}

export function NotesList() {
  const paths = useFileList('notes/');
  const [open, setOpen] = useState(false);
  const [name, setName] = useState('');
  const [folderChoice, setFolderChoice] = useState(TOP_LEVEL);
  const [newFolder, setNewFolder] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const groups = useMemo(() => {
    const top: string[] = [];
    const folders = new Map<string, string[]>();
    for (const path of paths) {
      if (!isOneLevelNote(path)) continue;
      const folder = folderOf(path);
      if (folder === null) {
        top.push(path);
      } else {
        const list = folders.get(folder);
        if (list) list.push(path);
        else folders.set(folder, [path]);
      }
    }
    return {
      top: top.sort((a, b) => a.localeCompare(b)),
      folders: [...folders.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([folder, files]) => ({ folder, files: files.sort((a, b) => a.localeCompare(b)) })),
    };
  }, [paths]);

  const folderOptions = [TOP_LEVEL, ...groups.folders.map((group) => group.folder), NEW_FOLDER];
  const total = groups.top.length + groups.folders.reduce((sum, group) => sum + group.files.length, 0);

  function reset(): void {
    setName('');
    setFolderChoice(TOP_LEVEL);
    setNewFolder('');
    setError(null);
    setBusy(false);
  }

  function close(): void {
    setOpen(false);
    reset();
  }

  async function create(): Promise<void> {
    const trimmed = name.trim();
    if (trimmed === '') {
      setError('Give the note a name.');
      return;
    }
    const slug = slugify(trimmed) || 'note';
    const folder =
      folderChoice === NEW_FOLDER ? slugify(newFolder) : folderChoice === TOP_LEVEL ? '' : folderChoice;
    if (folderChoice === NEW_FOLDER && folder === '') {
      setError('Give the folder a name.');
      return;
    }
    const path = folder === '' ? `notes/${slug}.md` : `notes/${folder}/${slug}.md`;
    if (!paths.includes(path)) {
      setBusy(true);
      try {
        await writeFile(path, `# ${trimmed}\n\n`);
      } catch {
        setBusy(false);
        setError('Could not create the note.');
        return;
      }
    }
    setOpen(false);
    reset();
    navigate(`/notes/${noteRoute(path)}`);
  }

  return (
    <section className="nt">
      <div className="nt-head">
        <h1 className="nt-title">NOTES</h1>
        <div className="nt-actions">
          <Button variant="primary" onClick={() => setOpen(true)}>
            NEW NOTE
          </Button>
        </div>
      </div>

      {total === 0 ? (
        <div className="nt-list">
          <p className="nt-empty">No notes yet. Make one to get started.</p>
        </div>
      ) : (
        <div className="nt-list">
          {groups.top.length > 0 ? (
            <ul className="nt-rows">
              {groups.top.map((path) => (
                <NoteRow key={path} path={path} />
              ))}
            </ul>
          ) : null}
          {groups.folders.map((group) => (
            <div className="nt-group" key={group.folder}>
              <h2 className="nt-group-title">{group.folder.toUpperCase()}</h2>
              <ul className="nt-rows">
                {group.files.map((path) => (
                  <NoteRow key={path} path={path} />
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}

      <Modal open={open} title="NEW NOTE" onClose={close}>
        <div className="nt-form">
          <TextInput
            label="NAME"
            placeholder="Note name"
            value={name}
            autoFocus
            onChange={(event) => setName(event.currentTarget.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault();
                void create();
              }
            }}
          />
          <Select label="FOLDER" value={folderChoice} options={folderOptions} onChange={setFolderChoice} />
          {folderChoice === NEW_FOLDER ? (
            <TextInput
              label="NEW FOLDER"
              placeholder="Folder name"
              value={newFolder}
              onChange={(event) => setNewFolder(event.currentTarget.value)}
            />
          ) : null}
          {error ? <p className="nt-error">{error}</p> : null}
          <div className="nt-modal-actions">
            <Button variant="ghost" onClick={close}>
              CANCEL
            </Button>
            <Button variant="primary" disabled={busy} onClick={() => void create()}>
              CREATE
            </Button>
          </div>
        </div>
      </Modal>
    </section>
  );
}
