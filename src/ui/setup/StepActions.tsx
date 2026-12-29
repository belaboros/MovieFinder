import { Button } from 'react-aria-components';

interface Props {
  next?: string;
  isDisabled?: boolean;
  onBack(): void;
  onNext(): void;
}

export function StepActions({ next = 'Continue', isDisabled = false, onBack, onNext }: Props) {
  return (
    <div className="actions">
      <Button className="secondary" onPress={onBack}>
        Back
      </Button>
      <Button className="primary" isDisabled={isDisabled} onPress={onNext}>
        {next}
      </Button>
    </div>
  );
}
