import { useEffect, useRef, useState } from 'react';
import type { Preferences } from '../../domain/preferences.ts';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { call } from '../call.ts';
import { ScoreRows } from '../preferences/ScoreRows.tsx';
import { Taste } from '../preferences/Taste.tsx';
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
}

function TooFewRequests({ left }: { left: number }) {
  if (left >= FULL_DOWNLOAD) return null;
  return (
    <p className="notice">
      The download needs about {FULL_DOWNLOAD} requests, and you have {left} left this month. It would continue next month.
    </p>
  );
}

/** Shown until the first titles have arrived. */
export function Setup({ status, preferences, onChange, onBegin, onEnd }: Props) {
  const [chosen, setChosen] = useState(0);
  const [country, setCountry] = useState('');
  const step = status.country ? DOWNLOAD : chosen;
  const heading = useRef<HTMLHeadingElement>(null);
  // Otherwise the keyboard would start again at the top of the window after each step.
  useEffect(() => heading.current?.focus(), [step]);
  useEffect(() => {
    onBegin();
    return onEnd;
  }, [onBegin, onEnd]);

  const onBack = () => setChosen(step - 1);
  const onNext = () => setChosen(step + 1);
  const steps = [
    () => <ConnectStep onNext={onNext} />,
    () => <CountryStep country={country} onCountry={setCountry} onBack={onBack} onNext={onNext} />,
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
