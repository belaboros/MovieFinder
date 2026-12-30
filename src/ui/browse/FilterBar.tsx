import type { ViewAction } from '../../bridge/contract.ts';
import { canHideBlacklisted, canHideWatched, type Filters, type Order } from '../../domain/browse.ts';
import { genreLabel, GENRES } from '../../domain/genres.ts';
import { STYLE_IDS } from '../../domain/styles.ts';
import type { Kind } from '../../domain/title.ts';
import type { ViewId } from '../../domain/views.ts';
import { Chips } from '../Chips.tsx';
import { Choice } from '../Choice.tsx';
import { directionText, styleLabel } from '../texts.ts';

const KINDS: { value: Kind | null; label: string }[] = [
  { value: null, label: 'All' },
  { value: 'movie', label: 'Movies' },
  { value: 'series', label: 'Series' },
];
const SORTS: { value: Order['by']; label: string }[] = [
  { value: 'score', label: 'Combined score' },
  { value: 'year', label: 'Year' },
  { value: 'title', label: 'Title' },
];

type Change = (filters: Partial<Filters>) => void;

export interface FilterBarProps {
  view: ViewId;
  filters: Filters;
  order: Order;
  /** All years in the data, the newest first. */
  years: number[];
  scoresExpired: boolean;
  onAction(action: ViewAction): void;
}

function Year({ label, name, value, years, onChange }: { label: string; name: string; value: number | null; years: number[]; onChange(year: number | null): void }) {
  return (
    <label className="inline">
      {label}
      <select aria-label={name} value={value ?? ''} onChange={(event) => onChange(event.target.value ? Number(event.target.value) : null)}>
        <option value="">Any</option>
        {years.map((year) => (
          <option key={year} value={year}>
            {year}
          </option>
        ))}
      </select>
    </label>
  );
}

function Tick({ label, isOn, onChange }: { label: string; isOn: boolean; onChange(on: boolean): void }) {
  return (
    <label className="tick">
      <input type="checkbox" checked={isOn} onChange={(event) => onChange(event.target.checked)} />
      {label}
    </label>
  );
}

function Sorting({ order, onAction }: Pick<FilterBarProps, 'order' | 'onAction'>) {
  const set = (next: Order) => onAction({ type: 'set_order', order: next });
  return (
    <div className="inline">
      <label className="inline">
        Sort by
        <select
          value={order.by}
          onChange={({ target }) => {
            const by = target.value as Order['by'];
            set({ by, down: by !== 'title' });
          }}
        >
          {SORTS.map(({ value, label }) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <button className="direction" onClick={() => set({ ...order, down: !order.down })}>
        {directionText(order)}
      </button>
    </div>
  );
}

function Hiding({ view, filters, change }: { view: ViewId; filters: Filters; change: Change }) {
  return (
    <div className="ticks">
      <Tick label="Hide rent or buy" isOn={filters.hideStore} onChange={(hideStore) => change({ hideStore })} />
      {canHideWatched(view) && (
        <Tick label="Hide watched" isOn={filters.hideWatched} onChange={(hideWatched) => change({ hideWatched })} />
      )}
      {canHideBlacklisted(view) && (
        <Tick label="Hide blacklisted" isOn={filters.hideBlacklisted} onChange={(hideBlacklisted) => change({ hideBlacklisted })} />
      )}
    </div>
  );
}

export function FilterBar({ view, filters, order, years, scoresExpired, onAction }: FilterBarProps) {
  const change: Change = (given) => onAction({ type: 'set_filters', filters: given });
  return (
    <>
      <div className="filters">
        <Choice label="Movies or series" options={KINDS} value={filters.kind} onChange={(kind) => change({ kind })} />
        <div className="inline">
          <Year label="Years" name="From year" value={filters.from} years={years} onChange={(from) => change({ from })} />
          <Year label="to" name="To year" value={filters.to} years={years} onChange={(to) => change({ to })} />
        </div>
        <Sorting order={order} onAction={onAction} />
        <Hiding view={view} filters={filters} change={change} />
      </div>
      <div className="chip-rows">
        <span>Genre</span>
        <Chips label="Genre" options={GENRES} chosen={filters.genres as (typeof GENRES)[number][]} nameOf={genreLabel} onChange={(genres) => change({ genres })} />
        <span>Style</span>
        <Chips label="Style" options={STYLE_IDS} chosen={filters.styles} nameOf={styleLabel} isDisabled={scoresExpired} onChange={(styles) => change({ styles })} />
      </div>
    </>
  );
}
