import { Button } from 'react-aria-components';
import { call } from '../call.ts';
import { cloudText } from './cloud-texts.ts';
import { useCloud } from './use-cloud.ts';

/** Says in the side bar where the user's data is. */
export function CloudPanel({ onOpenServices }: { onOpenServices(): void }) {
  const status = useCloud();
  if (!status) return null;
  const { connection, running, error } = status;
  const needsUser = connection === 'none' || connection === 'expired';
  return (
    <section className="cloud" aria-label="Google Drive">
      {error && !running && <p role="alert">{error}</p>}
      <span role="status">{cloudText(status, new Date())}</span>
      {needsUser ? (
        <Button className="link" onPress={onOpenServices}>
          {connection === 'none' ? 'Connect Google Drive' : 'Sign in again'}
        </Button>
      ) : (
        <Button className="side-button" onPress={() => void call('synchronize')}>
          Synchronize now
        </Button>
      )}
    </section>
  );
}
