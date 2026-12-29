import type { ViewAction, ViewState } from '../bridge/contract.ts';
import { FIRST_ORDER, NO_FILTERS } from '../domain/browse.ts';

/** What the user has chosen to see. How many titles that shows is worked out from it. */
export type Chosen = Omit<ViewState, 'shown'>;

export const START: Chosen = { view: 'browse', filters: NO_FILTERS, order: FIRST_ORDER, open: null };

/** Every change of the view goes through here, whether a click or the test server asked for it. */
export function applyViewAction(state: Chosen, action: ViewAction): Chosen {
  switch (action.type) {
    case 'open_view':
      return state.view === action.view ? state : { ...state, view: action.view, open: null };
    case 'set_filters':
      return { ...state, filters: { ...state.filters, ...action.filters } };
    case 'clear_filters':
      return { ...state, filters: NO_FILTERS };
    case 'set_order':
      return { ...state, order: action.order };
    case 'open_title':
      return { ...state, open: action.id };
  }
}
