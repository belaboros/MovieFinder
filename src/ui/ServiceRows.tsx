import { useEffect, useState } from 'react';
import { Button, Form, Input, Label, TextField } from 'react-aria-components';
import { SERVICE_NAMES, type ServiceId } from '../domain/request.ts';
import type { ServiceCheck } from '../domain/services.ts';
import { call } from './call.ts';

type Checks = Record<ServiceId, ServiceCheck>;
const SERVICES: { id: ServiceId; use: string; page: string }[] = [
  { id: 'catalogue', use: 'Tells which titles Apple TV offers in your country.', page: 'streaming-availability-key' },
  { id: 'scores', use: 'Supplies the scores and styles.', page: 'mdblist-key' },
];

interface KeyFormProps {
  service: (typeof SERVICES)[number];
  onChecked(check: ServiceCheck): void;
}

function KeyForm({ service, onChecked }: KeyFormProps) {
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  async function save() {
    setBusy(true);
    const check = await call<ServiceCheck>('save_key', { service: service.id, key });
    setBusy(false);
    if (check.connected) setKey('');
    onChecked(check);
  }
  return (
    <Form
      className="key-form"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <TextField type="password" value={key} onChange={setKey} autoComplete="off">
        <Label>{SERVICE_NAMES[service.id]} key</Label>
        <Input />
      </TextField>
      <Button type="submit" className="secondary" isDisabled={!key.trim() || busy}>
        {busy ? 'Testing' : 'Connect'}
      </Button>
      <Button className="link" onPress={() => void call('open_page', { page: service.page })}>
        Get a key
      </Button>
    </Form>
  );
}

function stateText(check: ServiceCheck | undefined): string {
  if (!check) return 'Checking the Keychain';
  return check.connected ? 'Connected' : 'Not connected';
}

/** The field for the key, or a button to change a key that works. */
function KeyArea({ service, connected, onChecked }: KeyFormProps & { connected: boolean }) {
  const [changing, setChanging] = useState(false);
  if (connected && !changing) {
    return (
      <Button className="link" onPress={() => setChanging(true)}>
        Change key
      </Button>
    );
  }
  return (
    <KeyForm
      service={service}
      onChecked={(result) => {
        setChanging(!result.connected);
        onChecked(result);
      }}
    />
  );
}

function ServiceRow({ service, check, onChecked }: KeyFormProps & { check: ServiceCheck | undefined }) {
  // The first answer is about a key that was already there.
  const [typed, setTyped] = useState(false);
  function remember(result: ServiceCheck) {
    setTyped(true);
    onChecked(result);
  }
  return (
    <section className="service" aria-label={SERVICE_NAMES[service.id]}>
      <header>
        <h2>{SERVICE_NAMES[service.id]}</h2>
        <span className={check?.connected ? 'badge good' : 'badge'} role="status">
          {stateText(check)}
        </span>
      </header>
      <p>
        {service.use} {check?.found && !typed && 'Found in Keychain.'}
      </p>
      {check?.error && <p role="alert">{check.error}</p>}
      {check && <KeyArea service={service} connected={check.connected} onChecked={remember} />}
    </section>
  );
}

/** The services and their keys. The same rows are used in the setup and in Preferences. */
export function ServiceRows({ onReady }: { onReady?: (ready: boolean) => void }) {
  const [checks, setChecks] = useState<Partial<Checks>>({});
  useEffect(() => {
    void call<Checks>('check_services').then(setChecks);
  }, []);
  const ready = !!checks.catalogue?.connected && !!checks.scores?.connected;
  useEffect(() => onReady?.(ready), [ready, onReady]);

  return (
    <div className="services">
      <section className="service" aria-label="Google Drive">
        <header>
          <h2>Google Drive</h2>
          <span className="badge">Comes later</span>
        </header>
        <p>Will keep a copy of your lists, ratings and preferences.</p>
      </section>
      {SERVICES.map((service) => (
        <ServiceRow
          key={service.id}
          service={service}
          check={checks[service.id]}
          onChecked={(check) => setChecks((known) => ({ ...known, [service.id]: check }))}
        />
      ))}
    </div>
  );
}
