import type { ViewAction, ViewState } from '../bridge/contract.ts';

export const START: ViewState = { view: 'browse' };

/** Every change of the view goes through here, whether a click or the test server asked for it. */
export function applyViewAction(state: ViewState, action: ViewAction): ViewState {
  return state.view === action.view ? state : { ...state, view: action.view };
}
