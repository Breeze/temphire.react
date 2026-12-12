import { ModelValidationMetadataMap, createValidationService } from 'ideablade-validation';
import { breezeEntityStore, breezeModelType, breezeValidator, installBreezeValidators } from 'ideablade-validation/breeze';
import { ValidationProvider } from 'ideablade-validation/react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Entity } from 'breeze-client';

import rules from '../../../../../server/TempHire.Server/Validation/validation.metadata.json';
import { newTestManager, renderWithProviders } from '../../../test-utils';
import type { Rate, StaffingResource } from '../../core/model';
import { ChangeNotifier } from '../../core/services/change-notifier';
import type { ResourceMgtUnitOfWork } from '../../core/services/resource-mgt-unit-of-work';
import { expressionFunctions } from '../../core/validation/expression-functions';
import { ResourceRates } from './ResourceRates';

/**
 * Port of the Angular client's `resource-mgt/sections/resource-rates.component.spec.ts`: a rate
 * shows in the same field whether the resource is being viewed or edited, read-only while it is
 * viewed, and using the read-only field never writes to the rate.
 */
describe('ResourceRates', () => {
  function render(rates: Rate[], readOnly: boolean) {
    class TestUnitOfWork extends ChangeNotifier {
      readonly version = () => 0;
    }

    return renderWithProviders(
      <ValidationProvider service={createValidationService({ modelTypeResolvers: [breezeModelType] })}>
        <ResourceRates
          staffingResource={{ rates } as unknown as StaffingResource}
          readOnly={readOnly}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
  }

  function setUp(readOnly: boolean) {
    const rate = newTestManager().createEntity('Rate', {
      id: crypto.randomUUID(),
      staffingResourceId: crypto.randomUUID(),
      amount: 1100.5,
    }) as unknown as Rate;
    rate.entityAspect.setUnchanged();

    render([rate], readOnly);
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

  it('shows "one per type" above the rows, until the rates have different types', async () => {
    class TestUnitOfWork extends ChangeNotifier {
      readonly version = () => 0;
    }
    const manager = newTestManager();
    const serverRules = Object.fromEntries(
      Object.entries(rules).filter(([key]) => !key.startsWith('$')),
    ) as ModelValidationMetadataMap;
    const validation = createValidationService({
      metadata: [serverRules],
      ...expressionFunctions,
      validators: [breezeValidator],
      modelTypeResolvers: [breezeModelType],
      entityStore: breezeEntityStore(manager),
    });
    installBreezeValidators(manager.metadataStore, validation);

    // Without an address or a phone number: those rules are broken too, and show in their own lists.
    const resource = manager.createEntity('StaffingResource', { id: crypto.randomUUID() }) as Entity & { id: string };
    const addRate = (rateTypeId: string) =>
      manager.createEntity('Rate', { id: crypto.randomUUID(), rateTypeId, staffingResourceId: resource.id, amount: 100 });
    const hourly = crypto.randomUUID();
    addRate(hourly);
    const second = addRate(hourly);

    const { container } = renderWithProviders(
      <ValidationProvider service={validation}>
        <ResourceRates
          staffingResource={resource as unknown as StaffingResource}
          readOnly={false}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
    const messages = () => [...container.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim());
    await waitFor(() => expect(messages()).toEqual(['A staffing resource must have only one rate per type']));

    act(() => void second.setProperty('rateTypeId', crypto.randomUUID()));
    await waitFor(() => expect(messages()).toEqual([]));
  });

  it('lists rates by type, with a new one last until it is saved', () => {
    const manager = newTestManager();
    const rate = (displayName: string, sequence: number) => {
      const type = manager.createEntity('RateType', { id: crypto.randomUUID(), displayName, sequence });
      return manager.createEntity('Rate', {
        id: crypto.randomUUID(),
        staffingResourceId: crypto.randomUUID(),
        rateTypeId: type.getProperty('id'),
        amount: 10,
      }) as unknown as Rate;
    };
    const perWeek = rate('Per Week', 3);
    const perHour = rate('Per Hour', 1);
    perWeek.entityAspect.setUnchanged();
    perHour.entityAspect.setUnchanged();
    const rates = [perWeek, perHour, rate('Per Day', 2)];

    const { container } = render(rates, false);

    const types = [...container.querySelectorAll('.rates__type')].map((e) => e.textContent);
    expect(types).toEqual(['Per Hour', 'Per Week', 'Per Day']);
  });
});
