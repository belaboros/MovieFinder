import type { SyncStatus } from '../domain/sync-status.ts';
import { VIEWS, type ViewId } from '../domain/views.ts';
import { CloudPanel } from './cloud/CloudPanel.tsx';
import { RefreshPanel } from './RefreshPanel.tsx';
import { count } from './texts.ts';

interface Props {
  current: ViewId;
  version: string;
  status: SyncStatus;
  /** How many titles each view has. */
  sizes: Partial<Record<ViewId, number>>;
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

export function Sidebar({ current, version, status, sizes, onOpen }: Props) {
  return (
    <aside className="side">
      <Brand />
      <nav aria-label="Main">
        {VIEWS.map(({ id, label }) => {
          const size = sizes[id];
          return (
            <button
              key={id}
              className="nav-item"
              onClick={() => onOpen(id)}
              aria-current={id === current ? 'page' : undefined}
              aria-description={size === undefined ? undefined : count(size, 'title')}
            >
              {label}
              <span aria-hidden="true">{size?.toLocaleString('en')}</span>
            </button>
          );
        })}
      </nav>
      <CloudPanel onOpenServices={() => onOpen('preferences')} />
      <RefreshPanel status={status} onOpenKeys={() => onOpen('preferences')} />
      <p className="version">{version && `Version ${version}`}</p>
    </aside>
  );
}
