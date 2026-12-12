import { createValidationService } from 'ideablade-validation';
import { breezeModelType } from 'ideablade-validation/breeze';
import { ValidationProvider } from 'ideablade-validation/react';
import { fireEvent, screen } from '@testing-library/react';

import { newTestManager, renderWithProviders } from '../../../test-utils';
import type { Rate, StaffingResource } from '../../core/model';
import { ChangeNotifier } from '../../core/services/change-notifier';
import type { ResourceMgtUnitOfWork } from '../../core/services/resource-mgt-unit-of-work';
import { ResourceRates } from './ResourceRates';

/**
 * Port of the Angular client's `resource-mgt/sections/resource-rates.component.spec.ts`: a rate
 * shows in the same field whether the resource is being viewed or edited, read-only while it is
 * viewed, and using the read-only field never writes to the rate.
 */
describe('ResourceRates', () => {
  function setUp(readOnly: boolean) {
    class TestUnitOfWork extends ChangeNotifier {
      readonly version = () => 0;
    }

    const rate = newTestManager().createEntity('Rate', {
      id: crypto.randomUUID(),
      staffingResourceId: crypto.randomUUID(),
      amount: 1100.5,
    }) as unknown as Rate;
    rate.entityAspect.setUnchanged();

    renderWithProviders(
      <ValidationProvider service={createValidationService({ modelTypeResolvers: [breezeModelType] })}>
        <ResourceRates
          staffingResource={{ rates: [rate] } as unknown as StaffingResource}
          readOnly={readOnly}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
    return { rate, input: screen.getByRole('textbox') as HTMLInputElement };
  }

  it('shows the amount in a read-only field while viewing', () => {
    const { input } = setUp(true);

    expect(input.value).toBe('$1,100.50');
    expect(input.readOnly).toBe(true);
  });

  it('shows the amount in an editable field while editing', () => {
    const { input } = setUp(false);

    expect(input.value).toBe('$1,100.50');
    expect(input.readOnly).toBe(false);
  });

  it('leaves the rate unchanged when the user visits the read-only field', () => {
    const { rate, input } = setUp(true);

    fireEvent.focus(input);
    fireEvent.keyDown(input, { key: 'ArrowUp', code: 'ArrowUp' });
    fireEvent.keyDown(input, { key: 'Backspace', code: 'Backspace' });
    fireEvent.blur(input);

    expect(rate.amount).toBe(1100.5);
    expect(rate.entityAspect.entityState.isUnchanged()).toBe(true);
  });
});
