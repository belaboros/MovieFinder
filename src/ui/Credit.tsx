import { call } from './call.ts';

/** MDBList asks for this wherever its scores are shown. */
export function Credit() {
  return (
    <button className="link credit" onClick={() => void call('open_page', { page: 'mdblist' })}>
      Data via MDBList
    </button>
  );
}
