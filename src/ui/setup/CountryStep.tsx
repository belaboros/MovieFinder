import { CountryField } from '../CountryField.tsx';
import { StepActions } from './StepActions.tsx';

interface Props {
  country: string;
  onCountry(code: string): void;
  onBack(): void;
  onNext(): void;
}

export function CountryStep({ country, onCountry, onBack, onNext }: Props) {
  return (
    <>
      <p className="intro">MovieFinder lists what Apple TV offers in your country, including titles to rent or buy.</p>
      <CountryField label="Home country" value={country} onChange={onCountry} />
      <section className="service" aria-label="Apple TV">
        <h2>Apple TV</h2>
        <p>Subscription titles, and titles to rent or buy. Other services are planned for later.</p>
      </section>
      <StepActions onBack={onBack} onNext={onNext} isDisabled={!country} />
    </>
  );
}
