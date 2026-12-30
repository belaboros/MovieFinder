import { useState } from 'react';
import { Button, Form, Input, Label, TextField } from 'react-aria-components';
import type { CloudStatus, GoogleClient, Loss, Side } from '../../domain/cloud.ts';
import { call } from '../call.ts';
import { cloudText } from './cloud-texts.ts';
import { ReplaceDialog } from './ReplaceDialog.tsx';
import { useCloud } from './use-cloud.ts';

interface ActionProps {
  status: CloudStatus;
  /** What was typed, kept until the sign-in has succeeded. */
  client: GoogleClient;
  setClient(client: GoogleClient): void;
  /** The user has used this row, so what replaces the used button takes over the keyboard focus. */
  hasFocus: boolean;
  setFocus(hasFocus: boolean): void;
  onError(text: string): void;
  onDisconnected(): void;
}

function SignInForm({ client: { id, secret }, setClient, hasFocus, setFocus, onError }: ActionProps) {
  function connect(): void {
    onError('');
    setFocus(true);
    call('connect_drive', { id, secret }).catch((error: Error) => onError(error.message));
  }
  return (
    <Form
      className="key-form"
      onSubmit={(event) => {
        event.preventDefault();
        connect();
      }}
    >
      <TextField value={id} autoFocus={hasFocus} onChange={(text) => setClient({ id: text, secret })} autoComplete="off">
        <Label>Client ID</Label>
        <Input />
      </TextField>
      <TextField type="password" value={secret} onChange={(text) => setClient({ id, secret: text })} autoComplete="off">
        <Label>Client secret</Label>
        <Input />
      </TextField>
      <Button type="submit" className="secondary" isDisabled={!id.trim() || !secret.trim()}>
        Sign in with Google
      </Button>
      <Button className="link" onPress={() => void call('open_page', { page: 'google-drive-guide' })}>
        How to get these
      </Button>
    </Form>
  );
}

function Replacing({ onError }: { onError(text: string): void }) {
  const [asking, setAsking] = useState<{ side: Side; loss: Loss } | null>(null);
  function ask(side: Side): void {
    onError('');
    call<Record<Side, Loss>>('compare_copies').then(
      (losses) => setAsking({ side, loss: losses[side] }),
      (error: Error) => onError(error.message),
    );
  }
  return (
    <>
      <Button className="link" onPress={() => ask('drive')}>
        Replace the copy in Google Drive
      </Button>
      <Button className="link" onPress={() => ask('mac')}>
        Replace the data on this Mac
      </Button>
      {asking && <ReplaceDialog {...asking} onClose={() => setAsking(null)} />}
    </>
  );
}

function Connected({ status, hasFocus, setFocus, onError, onDisconnected }: ActionProps) {
  const isExpired = status.connection === 'expired';
  function disconnect(): void {
    setFocus(true);
    void call('disconnect_drive').then(onDisconnected);
  }
  return (
    <div className="drive-actions">
      <Button
        className="secondary"
        autoFocus={hasFocus}
        onPress={() => void call(isExpired ? 'reconnect_drive' : 'synchronize')}
      >
        {isExpired ? 'Sign in again' : 'Synchronize now'}
      </Button>
      {!isExpired && <Replacing onError={onError} />}
      <Button className="link" onPress={disconnect}>
        Disconnect
      </Button>
    </div>
  );
}

const NO_CLIENT: GoogleClient = { id: '', secret: '' };

const BADGES: Record<CloudStatus['connection'], string> = {
  none: 'Not connected',
  connected: 'Connected',
  expired: 'Sign in again',
  offline: 'No connection',
};

function Actions(props: ActionProps) {
  const { status } = props;
  if (status.signingIn) {
    return (
      <div className="drive-actions" role="status">
        <span>Finish the sign-in in your browser.</span>
        <Button className="secondary" autoFocus onPress={() => void call('cancel_connect')}>
          Cancel
        </Button>
      </div>
    );
  }
  return status.connection === 'none' ? <SignInForm {...props} /> : <Connected {...props} />;
}

/** Google Drive among the services, in the setup and in Preferences. */
export function DriveRow() {
  const status = useCloud();
  const [problem, setProblem] = useState('');
  const [wasDisconnected, setDisconnected] = useState(false);
  const [client, setClient] = useState(NO_CLIENT);
  const [hasFocus, setFocus] = useState(false);
  if (!status) return null;
  const { connection, account } = status;
  const error = problem || status.error;
  return (
    <section className="service" aria-label="Google Drive">
      <header>
        <h2>Google Drive</h2>
        <span className={connection === 'connected' ? 'badge good' : 'badge'} role="status">
          {BADGES[connection]}
        </span>
      </header>
      {account === null ? (
        <p>Keeps a copy of your lists, ratings, preferences and movie list, for another Mac or a lost one. You can also connect it later.</p>
      ) : (
        <p>
          Connected as {account}. {cloudText(status, new Date())}.
        </p>
      )}
      {wasDisconnected && connection === 'none' && <p role="status">Disconnected. The files stay in your Google Drive.</p>}
      {error && <p role="alert">{error}</p>}
      <Actions
        status={status}
        client={account === null ? client : NO_CLIENT}
        setClient={setClient}
        hasFocus={hasFocus}
        setFocus={setFocus}
        onError={setProblem}
        onDisconnected={() => {
          setClient(NO_CLIENT);
          setDisconnected(true);
        }}
      />
    </section>
  );
}
