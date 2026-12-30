import { useEffect, useRef, useState } from 'react';
import type { Preferences } from '../../domain/preferences.ts';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ScoreRows } from '../preferences/ScoreRows.tsx';
import { Taste } from '../preferences/Taste.tsx';
import { useCloud } from '../cloud/use-cloud.ts';
import { Brand } from '../Sidebar.tsx';
import { FULL_DOWNLOAD } from '../texts.ts';
import type { ChangePreferences } from '../use-preferences.ts';
import { ConnectStep } from './ConnectStep.tsx';
import { CountryStep } from './CountryStep.tsx';
import { DownloadStep } from './DownloadStep.tsx';
import { StepActions } from './StepActions.tsx';

const STEPS = ['Connect your services', 'Country and services', 'What you like', 'Scores you trust', 'Download movie data'];
const DOWNLOAD = STEPS.length - 1;

interface Props {
  status: SyncStatus;
  preferences: Preferences;
  onChange: ChangePreferences;
  onBegin(): void;
  /** The first titles have arrived. */
  onEnd(): void;
  /** Everything came from Google Drive, so there was nothing to choose or download. */
  onRestored(): void;
  /** The user is at the first step, so the setup must not end by itself when a list comes from Google Drive. */
  onConnecting(isConnecting: boolean): void;
}

function TooFewRequests({ left }: { left: number }) {
  if (left >= FULL_DOWNLOAD) return null;
  return (
    <p className="notice">
      The download needs about {FULL_DOWNLOAD} requests, and you have {left} left this month. It would continue next month.
    </p>
  );
}

/** A list from Google Drive does not end the first step, because the keys may still be missing. A download does. */
function useConnecting(status: SyncStatus, hasDrive: boolean, onConnecting: Props['onConnecting']) {
  const [mayConnect, setConnecting] = useState(!status.country);
  const isConnecting = mayConnect && (!status.country || hasDrive);
  useEffect(() => onConnecting(isConnecting), [isConnecting, onConnecting]);
  return [isConnecting, setConnecting] as const;
}

/** Shown until the first titles have arrived. */
export function Setup({ status, preferences, onChange, onBegin, onEnd, onRestored, onConnecting }: Props) {
  const [chosen, setChosen] = useState(0);
  const [picked, setPicked] = useState('');
  const cloud = useCloud();
  const [isConnecting, setConnecting] = useConnecting(status, !!cloud && cloud.connection !== 'none', onConnecting);
  const step = status.country && !isConnecting ? DOWNLOAD : chosen;
  const country = picked || (cloud?.countryElsewhere ?? '');
  const heading = useRef<HTMLHeadingElement>(null);
  // Otherwise the keyboard would start again at the top of the window after each step.
  useEffect(() => heading.current?.focus(), [step]);
  useEffect(() => {
    onBegin();
    return onEnd;
  }, [onBegin, onEnd]);

  function onBack(): void {
    setConnecting(step === 1);
    setChosen(step - 1);
  }
  const onNext = () => setChosen(step + 1);
  function leaveConnect(): void {
    setConnecting(false);
    if (!status.country) return onNext();
    onRestored();
    if (status.scoresExpired || status.scoresMissing) void call('renew_scores');
  }
  const steps = [
    () => <ConnectStep status={status} onNext={leaveConnect} />,
    () => <CountryStep country={country} onCountry={setPicked} onBack={onBack} onNext={onNext} />,
    () => (
      <>
        <p className="intro">Choose what you usually enjoy. You can change this at any time in Preferences.</p>
        <Taste preferences={preferences} onChange={onChange} />
        <StepActions onBack={onBack} onNext={onNext} />
      </>
    ),
    () => (
      <>
        <ScoreRows preferences={preferences} onChange={onChange} />
        <TooFewRequests left={status.requestsLeft} />
        <StepActions next="Download movie data" onBack={onBack} onNext={() => void call('start_download', { country })} />
      </>
    ),
    () => <DownloadStep status={status} />,
  ];
  return (
    <div className="app">
      <aside className="side">
        <Brand />
        <ol className="steps">
          {STEPS.map((label, index) => (
            <li key={label} aria-current={index === step ? 'step' : undefined}>
              {label}
            </li>
          ))}
        </ol>
      </aside>
      <main className="main setup">
        <h1 ref={heading} tabIndex={-1}>
          {step === 0 ? 'Welcome to MovieFinder' : STEPS[step]}
        </h1>
        {steps[step]?.()}
      </main>
    </div>
  );
}
