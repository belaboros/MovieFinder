import { useState } from 'react';
import { Button } from 'react-aria-components';
import { ServiceRows } from '../ServiceRows.tsx';

export function ConnectStep({ onNext }: { onNext(): void }) {
  const [ready, setReady] = useState(false);
  return (
    <>
      <p className="intro">
        MovieFinder gets its data from two services. Each one needs a free key of your own, which stays in the Keychain of
        this Mac.
      </p>
      <ServiceRows onReady={setReady} />
      <div className="actions">
        <Button className="primary" isDisabled={!ready} onPress={onNext}>
          Continue
        </Button>
      </div>
    </>
  );
}
