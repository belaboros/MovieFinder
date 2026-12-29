import { useEffect, useRef, useState } from 'react';
import type { SyncStatus } from '../../domain/sync-status.ts';
import { Brand } from '../Sidebar.tsx';
import { ConnectStep } from './ConnectStep.tsx';
import { CountryStep } from './CountryStep.tsx';
import { DownloadStep } from './DownloadStep.tsx';

const STEPS = ['Connect your services', 'Country and services', 'Download movie data'];

/** Shown until the first titles have arrived. */
export function Setup({ status }: { status: SyncStatus }) {
  const [chosen, setChosen] = useState(0);
  const step = status.country ? 2 : chosen;
  const heading = useRef<HTMLHeadingElement>(null);
  // Otherwise the keyboard would start again at the top of the window after each step.
  useEffect(() => heading.current?.focus(), [step]);

  return (
    <div className="app">
      <aside className="side">
        <Brand />
        <ol className="steps">
          {STEPS.map((label, index) => (
            <li key={label} {...(index === step ? { 'aria-current': 'step' as const } : {})}>
              {label}
            </li>
          ))}
        </ol>
      </aside>
      <main className="main setup">
        <h1 ref={heading} tabIndex={-1}>
          {step === 0 ? 'Welcome to MovieFinder' : STEPS[step]}
        </h1>
        {step === 0 && <ConnectStep onNext={() => setChosen(1)} />}
        {step === 1 && <CountryStep requestsLeft={status.requestsLeft} onBack={() => setChosen(0)} />}
        {step === 2 && <DownloadStep status={status} />}
      </main>
    </div>
  );
}
