import { genreLabel, GENRES } from '../../domain/genres.ts';
import type { Preferences } from '../../domain/preferences.ts';
import { STYLE_IDS } from '../../domain/styles.ts';
import { Chips } from '../Chips.tsx';
import { styleLabel } from '../texts.ts';
import type { ChangePreferences } from '../use-preferences.ts';

export function Taste({ preferences, onChange }: { preferences: Preferences; onChange: ChangePreferences }) {
  return (
    <>
      <strong>Genres</strong>
      <Chips
        label="Genres"
        options={GENRES}
        chosen={preferences.genres as (typeof GENRES)[number][]}
        nameOf={genreLabel}
        onChange={(genres) => onChange({ genres })}
      />
      <strong>Styles</strong>
      <Chips label="Styles" options={STYLE_IDS} chosen={preferences.styles} nameOf={styleLabel} onChange={(styles) => onChange({ styles })} />
      <p className="muted">A title fits when it has at least one of these genres or styles.</p>
    </>
  );
}
