import { Button } from 'react-aria-components';
import type { SyncStatus } from '../domain/sync-status.ts';
import { VIEWS, type ViewId } from '../domain/views.ts';
import { RefreshPanel } from './RefreshPanel.tsx';

interface Props {
  current: ViewId;
  version: string;
  status: SyncStatus;
  onOpen(view: ViewId): void;
}

function Logo() {
  return (
    <svg width="30" height="30" viewBox="0 0 30 30" aria-hidden="true">
      <rect x="1" y="5" width="28" height="20" rx="3" className="logo-ticket" />
      <circle cx="1" cy="15" r="4" className="logo-hole" />
      <circle cx="29" cy="15" r="4" className="logo-hole" />
      <path d="M12 10l8 5-8 5z" className="logo-hole" />
    </svg>
  );
}

export function Brand() {
  return (
    <div className="brand">
      <Logo />
      <span>MovieFinder</span>
    </div>
  );
}

export function Sidebar({ current, version, status, onOpen }: Props) {
  return (
    <aside className="side">
      <Brand />
      <nav aria-label="Main">
        {VIEWS.map((view) => (
          <Button
            key={view.id}
            className="nav-item"
            onPress={() => onOpen(view.id)}
            {...(view.id === current ? { 'aria-current': 'page' as const } : {})}
          >
            {view.label}
          </Button>
        ))}
      </nav>
      <RefreshPanel status={status} onOpenKeys={() => onOpen('preferences')} />
      <p className="version">{version && `Version ${version}`}</p>
    </aside>
  );
}
