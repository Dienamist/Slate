import { useRoute } from '../../router';
import { NotesEditor } from './NotesEditor';
import { NotesList } from './NotesList';
import './notes.css';

const PREFIX = '/notes/';

function decode(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export default function NotesSection() {
  const route = useRoute();
  if (route.startsWith(PREFIX)) {
    const rel = decode(route.slice(PREFIX.length).replace(/\/+$/, ''));
    if (rel !== '') return <NotesEditor key={rel} path={`notes/${rel}`} />;
  }
  return <NotesList />;
}
