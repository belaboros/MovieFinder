import { useState } from 'react';
import type { Preferences } from '../../domain/preferences.ts';
import { SOURCES, type SourceId } from '../../domain/title.ts';
import { Choice } from '../Choice.tsx';
import { scoreText } from '../texts.ts';
import type { ChangePreferences } from '../use-preferences.ts';

type Rule = Preferences['scores'][SourceId];

function ScoreRow({ id, label, rule, onChange }: { id: SourceId; label: string; rule: Rule; onChange(rule: Rule): void }) {
  // While the slider moves, only the number beside it changes. It is saved when it is let go.
  const [moving, setMoving] = useState<number | null>(null);
  const min = moving ?? rule.min;
  function letGo(): void {
    if (moving !== null && moving !== rule.min) onChange({ ...rule, min: moving });
    setMoving(null);
  }
  return (
    <div className="score-row">
      <label className="tick">
        <input type="checkbox" checked={rule.on} onChange={(event) => onChange({ ...rule, on: event.target.checked })} />
        <strong>{label}</strong>
      </label>
      <input
        type="range"
        min="0"
        max="100"
        value={min}
        disabled={!rule.on}
        aria-label={`Lowest ${label} score`}
        aria-valuetext={scoreText(id, min)}
        onChange={(event) => setMoving(Number(event.target.value))}
        onPointerUp={letGo}
        onKeyUp={letGo}
        onBlur={letGo}
      />
      <span>{rule.on ? `${scoreText(id, min)} or more` : 'Not used'}</span>
    </div>
  );
}

const COMBINE = [
  { value: 'and', label: 'All of these (AND)' },
  { value: 'or', label: 'Any of these (OR)' },
] as const;

export function ScoreRows({ preferences, onChange }: { preferences: Preferences; onChange: ChangePreferences }) {
  const { scores, combine } = preferences;
  return (
    <>
      <p className="muted">
        Ticked scores are averaged into the combined score, from 0 to 100. Drag a slider to set the lowest score you accept.
      </p>
      {SOURCES.map(({ id, label }) => (
        <ScoreRow key={id} id={id} label={label} rule={scores[id]} onChange={(rule) => onChange({ scores: { ...scores, [id]: rule } })} />
      ))}
      <div className="inline">
        <strong>A title must reach</strong>
        <Choice<Preferences['combine']> label="How score conditions combine" options={COMBINE} value={combine} onChange={(next) => onChange({ combine: next })} />
      </div>
      <p className="muted">When a title has no score from one source, that condition is skipped.</p>
    </>
  );
}
