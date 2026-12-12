import { vi } from 'vitest';
import { createValidationService } from 'ideablade-validation';
import { breezeModelType } from 'ideablade-validation/breeze';
import { ValidationProvider } from 'ideablade-validation/react';
import { act, fireEvent, screen } from '@testing-library/react';

import { newTestManager, renderWithProviders } from '../../../test-utils';
import type { Address, StaffingResource } from '../../core/model';
import { ChangeNotifier } from '../../core/services/change-notifier';
import type { ResourceMgtUnitOfWork } from '../../core/services/resource-mgt-unit-of-work';
import { ResourceAddress } from './ResourceAddress';

/**
 * Port of the "shows a change made outside the card" test in the Angular client's
 * `resource-mgt/sections/resource-address.component.spec.ts`.  Address completion, which the
 * Angular spec also covers there, is tested with the field in `AddressLine1Input.spec.tsx`.
 */
describe('ResourceAddress', () => {
  it('shows a change made outside the card', () => {
    const manager = newTestManager();

    // A unit of work that notifies on every entity change, as `UnitOfWork` does.
    class TestUnitOfWork extends ChangeNotifier {
      private count = 0;
      readonly version = () => this.count;
      readonly states = { allInCache: () => [] };
      constructor() {
        super();
        manager.entityChanged.subscribe(() => {
          this.count++;
          this.notify();
        });
      }
    }

    const address = manager.createEntity('Address', {
      id: crypto.randomUUID(),
      staffingResourceId: crypto.randomUUID(),
      address1: '9 Old Rd',
      city: 'Tacoma',
    }) as unknown as Address;

    const { container } = renderWithProviders(
      <ValidationProvider service={createValidationService({ modelTypeResolvers: [breezeModelType] })}>
        <ResourceAddress
          address={address}
          staffingResource={{} as StaffingResource}
          readOnly={false}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
    const city = () => (container.querySelector(`#city-${address.id}`) as HTMLInputElement).value;
    expect(city()).toBe('Tacoma');

    act(() => {
      address.city = 'Spokane';
    });

    expect(city()).toBe('Spokane');
  });

  /**
   * While viewing, the state and the primary flag are `readOnly`, not `disabled`, so they stay as
   * readable as the text boxes.  The user can still focus them, so neither mouse nor keyboard may
   * change anything.
   */
  it('cannot be changed while viewing', () => {
    const washington = { id: crypto.randomUUID(), name: 'Washington' };
    const texas = { id: crypto.randomUUID(), name: 'Texas' };
    const address = newTestManager().createEntity('Address', {
      id: crypto.randomUUID(),
      staffingResourceId: crypto.randomUUID(),
      stateId: texas.id,
      primary: false,
    }) as unknown as Address;
    address.entityAspect.setUnchanged();
    const setPrimaryAddress = vi.fn();
    class TestUnitOfWork extends ChangeNotifier {
      readonly version = () => 0;
      readonly states = { allInCache: () => [texas, washington] };
    }

    const { container } = renderWithProviders(
      <ValidationProvider service={createValidationService({ modelTypeResolvers: [breezeModelType] })}>
        <ResourceAddress
          address={address}
          staffingResource={{ setPrimaryAddress } as unknown as StaffingResource}
          readOnly={true}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
    const state = container.querySelector(`#state-${address.id}`) as HTMLInputElement;
    expect(state.value).toBe('Texas');
    expect(state.disabled).toBe(false);

    fireEvent.focus(state);
    fireEvent.click(state);
    for (const code of ['ArrowDown', 'ArrowDown', 'Enter']) {
      fireEvent.keyDown(state, { key: code, code });
    }
    fireEvent.blur(state);

    const primary = screen.getByRole('radio', { name: 'Primary' }) as HTMLInputElement;
    expect(primary.disabled).toBe(false);
    fireEvent.click(primary);

    expect(state.value).toBe('Texas');
    expect(primary.checked).toBe(false);
    expect(setPrimaryAddress).not.toHaveBeenCalled();
    expect(address.entityAspect.entityState.isUnchanged()).toBe(true);
  });
});
