import type { ReactNode } from 'react';

export type IconName =
  | 'today'
  | 'business'
  | 'school'
  | 'tasks'
  | 'notes'
  | 'capture'
  | 'inbox'
  | 'search'
  | 'sync'
  | 'check'
  | 'close'
  | 'mic'
  | 'chevron'
  | 'plus';

export interface IconProps {
  name: IconName;
  size?: 16 | 24;
  title?: string;
}

const GLYPHS: Record<IconName, ReactNode> = {
  today: (
    <>
      <rect x="2" y="3" width="12" height="2" />
      <rect x="2" y="13" width="12" height="2" />
      <rect x="2" y="5" width="2" height="8" />
      <rect x="12" y="5" width="2" height="8" />
      <rect x="5" y="1" width="2" height="3" />
      <rect x="9" y="1" width="2" height="3" />
      <rect x="7" y="9" width="2" height="2" />
    </>
  ),
  business: (
    <>
      <rect x="6" y="2" width="4" height="2" />
      <rect x="2" y="6" width="12" height="2" />
      <rect x="2" y="8" width="2" height="6" />
      <rect x="12" y="8" width="2" height="6" />
      <rect x="2" y="12" width="12" height="2" />
      <rect x="7" y="8" width="2" height="2" />
    </>
  ),
  school: (
    <>
      <rect x="2" y="6" width="12" height="2" />
      <rect x="4" y="8" width="8" height="2" />
      <rect x="6" y="10" width="4" height="4" />
      <rect x="12" y="8" width="1" height="3" />
      <rect x="12" y="11" width="2" height="2" />
    </>
  ),
  tasks: (
    <>
      <rect x="2" y="3" width="3" height="2" />
      <rect x="7" y="3" width="7" height="2" />
      <rect x="2" y="8" width="3" height="2" />
      <rect x="7" y="8" width="7" height="2" />
      <rect x="2" y="13" width="3" height="2" />
      <rect x="7" y="13" width="7" height="2" />
    </>
  ),
  notes: (
    <>
      <rect x="3" y="2" width="10" height="2" />
      <rect x="3" y="12" width="10" height="2" />
      <rect x="3" y="4" width="2" height="8" />
      <rect x="11" y="6" width="2" height="6" />
      <rect x="9" y="2" width="2" height="2" />
      <rect x="5" y="6" width="4" height="2" />
      <rect x="5" y="9" width="5" height="2" />
    </>
  ),
  capture: (
    <>
      <rect x="2" y="2" width="5" height="2" />
      <rect x="2" y="2" width="2" height="5" />
      <rect x="9" y="2" width="5" height="2" />
      <rect x="12" y="2" width="2" height="5" />
      <rect x="2" y="9" width="2" height="5" />
      <rect x="2" y="12" width="5" height="2" />
      <rect x="12" y="9" width="2" height="5" />
      <rect x="9" y="12" width="5" height="2" />
      <rect x="7" y="7" width="2" height="2" />
    </>
  ),
  inbox: (
    <>
      <rect x="2" y="3" width="2" height="8" />
      <rect x="12" y="3" width="2" height="8" />
      <rect x="2" y="11" width="12" height="2" />
      <rect x="4" y="8" width="3" height="2" />
      <rect x="9" y="8" width="3" height="2" />
      <rect x="7" y="10" width="2" height="2" />
    </>
  ),
  search: (
    <>
      <rect x="3" y="3" width="8" height="2" />
      <rect x="3" y="9" width="8" height="2" />
      <rect x="3" y="5" width="2" height="4" />
      <rect x="9" y="5" width="2" height="4" />
      <rect x="10" y="10" width="2" height="2" />
      <rect x="12" y="12" width="2" height="2" />
    </>
  ),
  sync: (
    <>
      <rect x="3" y="4" width="8" height="2" />
      <rect x="11" y="2" width="2" height="2" />
      <rect x="11" y="6" width="2" height="2" />
      <rect x="5" y="10" width="8" height="2" />
      <rect x="3" y="8" width="2" height="2" />
      <rect x="3" y="12" width="2" height="2" />
    </>
  ),
  check: (
    <>
      <rect x="3" y="8" width="2" height="2" />
      <rect x="5" y="10" width="2" height="2" />
      <rect x="7" y="8" width="2" height="2" />
      <rect x="9" y="6" width="2" height="2" />
      <rect x="11" y="4" width="2" height="2" />
    </>
  ),
  close: (
    <>
      <rect x="4" y="4" width="2" height="2" />
      <rect x="6" y="6" width="2" height="2" />
      <rect x="8" y="8" width="2" height="2" />
      <rect x="10" y="10" width="2" height="2" />
      <rect x="10" y="4" width="2" height="2" />
      <rect x="8" y="6" width="2" height="2" />
      <rect x="6" y="8" width="2" height="2" />
      <rect x="4" y="10" width="2" height="2" />
    </>
  ),
  mic: (
    <>
      <rect x="6" y="2" width="4" height="7" />
      <rect x="4" y="9" width="2" height="2" />
      <rect x="10" y="9" width="2" height="2" />
      <rect x="6" y="11" width="4" height="2" />
      <rect x="7" y="13" width="2" height="2" />
      <rect x="5" y="15" width="6" height="1" />
    </>
  ),
  chevron: (
    <>
      <rect x="3" y="5" width="2" height="2" />
      <rect x="5" y="7" width="2" height="2" />
      <rect x="7" y="9" width="2" height="2" />
      <rect x="9" y="7" width="2" height="2" />
      <rect x="11" y="5" width="2" height="2" />
    </>
  ),
  plus: (
    <>
      <rect x="7" y="3" width="2" height="10" />
      <rect x="3" y="7" width="10" height="2" />
    </>
  ),
};

export function Icon({ name, size = 16, title }: IconProps) {
  return (
    <svg
      className="pk-icon"
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="currentColor"
      shapeRendering="crispEdges"
      focusable="false"
      role={title ? 'img' : undefined}
      aria-hidden={title ? undefined : true}
    >
      {title ? <title>{title}</title> : null}
      {GLYPHS[name]}
    </svg>
  );
}
