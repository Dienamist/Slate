import type { ReactNode } from 'react';

/** Placeholder: replaced by WP-04 (nav rail / bottom bar, status line, capture button). */
export function Layout({ children }: { section: string; children: ReactNode }) {
  return <main style={{ padding: 24 }}>{children}</main>;
}
