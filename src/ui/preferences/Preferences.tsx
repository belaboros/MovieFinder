import type { Preferences } from '../../domain/preferences.ts';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { ServiceRows } from '../ServiceRows.tsx';
import { count } from '../texts.ts';
import type { ChangePreferences } from '../use-preferences.ts';
import { CountrySetting } from './Country.tsx';
import { ScoreRows } from './ScoreRows.tsx';
import { Taste } from './Taste.tsx';

interface Props {
  heading: string;
  status: SyncStatus;
  preferences: Preferences;
  /** How many titles match the preferences, of how many. */
  matching: { shown: number; total: number };
  onChange: ChangePreferences;
  onShowMatching(): void;
}

export function PreferencesView({ heading, status, preferences, matching, onChange, onShowMatching }: Props) {
  return (
    <div className="setup">
      <h1>{heading}</h1>
      <p className="muted">Changes apply at once.</p>
      <div className="mine-bar">
        <strong role="status" aria-label="Matching titles">
          {matching.shown.toLocaleString('en')} of {count(matching.total, 'title')} match your preferences
        </strong>
        <button className="primary" onClick={onShowMatching}>
          Show these titles
        </button>
      </div>
      <section className="setting" aria-label="What you like">
        <h2>What you like</h2>
        <Taste preferences={preferences} onChange={onChange} />
      </section>
      <section className="setting" aria-label="Scores you trust">
        <h2>Scores you trust</h2>
        <ScoreRows preferences={preferences} onChange={onChange} />
      </section>
      <CountrySetting status={status} />
      <ServiceRows />
    </div>
  );
}
