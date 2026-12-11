import { useEffect, useState } from 'react';
import { useSession, writeFile } from './session';

/** Current local content of a data file (null = missing). Re-reads after any local write or pull. */
export function useFile(path: string | null): { content: string | null; loading: boolean; save(next: string | null): Promise<void> } {
  const engine = useSession((s) => s.engine);
  const revision = useSession((s) => s.revision);
  const [state, setState] = useState<{ path: string | null; content: string | null; loading: boolean }>({ path, content: null, loading: true });

  useEffect(() => {
    let live = true;
    if (!engine || !path) {
      setState({ path, content: null, loading: false });
      return;
    }
    engine.read(path).then((content) => live && setState({ path, content, loading: false }));
    return () => {
      live = false;
    };
  }, [engine, path, revision]);

  return {
    content: state.path === path ? state.content : null,
    loading: state.path !== path || state.loading,
    save: (next) => (path ? writeFile(path, next) : Promise.resolve()),
  };
}

/** Paths of local files under a prefix (e.g. "notes/"), sorted. */
export function useFileList(prefix: string): string[] {
  const engine = useSession((s) => s.engine);
  const revision = useSession((s) => s.revision);
  const [paths, setPaths] = useState<string[]>([]);
  useEffect(() => {
    let live = true;
    engine?.list(prefix).then((p) => live && setPaths(p));
    return () => {
      live = false;
    };
  }, [engine, prefix, revision]);
  return paths;
}

export { writeFile };
