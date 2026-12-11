import { ModelValidationMetadataMap, createValidationService } from 'ideablade-validation';
import { breezeEntityStore, breezeModelType, breezeValidator, installBreezeValidators } from 'ideablade-validation/breeze';
import { ValidationProvider } from 'ideablade-validation/react';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { Entity } from 'breeze-client';
import { vi } from 'vitest';

import rules from '../../../../../server/TempHire.Server/Validation/validation.metadata.json';
import { newTestManager, renderWithProviders } from '../../../test-utils';
import { displayNameMetadata, setDisplayNames } from '../../core/model-display-names';
import { StaffingResource } from '../../core/model';
import { ChangeNotifier } from '../../core/services/change-notifier';
import { ResourceMgtUnitOfWork } from '../../core/services/resource-mgt-unit-of-work';
import { ResourceAddressList } from './ResourceAddressList';
import { expressionFunctions } from '../../core/validation/expression-functions';

const addressType = { id: crypto.randomUUID(), displayName: 'Work Address' };

// The type dialog: resolves with the chosen type after the click handler has returned.  `vi.mock`
// replaces the module for this test file - the counterpart of providing a stand-in service with
// `{ provide: AppDialogService, useValue: ... }`.
vi.mock('../../core/services/dialog.service', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openDialog: () => Promise.resolve(addressType),
}));

/**
 * Port of the Angular client's `resource-mgt/sections/resource-address-list.component.spec.ts`.
 *
 * Regression test: an address added after the type dialog closes must appear at once.  The add
 * finishes after an `await`, outside any event in the component; React only re-renders because the
 * unit of work tells it an entity changed (`useUnitOfWork`).
 *
 * The entities are real Breeze entities built from the checked-in metadata, so `addresses` is a
 * real relation array that Breeze changes in place.  The model classes are not registered (Breeze
 * binds a class to one store per page), so `addAddress` is stood in for.
 */
describe('ResourceAddressList', () => {
  function setUp() {
    const manager = newTestManager();

    // A unit of work that notifies on every entity change, as `UnitOfWork` does.
    class TestUnitOfWork extends ChangeNotifier {
      private count = 0;
      readonly version = () => this.count;
      readonly addressTypes = { allInCache: () => [addressType] };
      readonly states = { allInCache: () => [] };
      constructor() {
        super();
        manager.entityChanged.subscribe(() => {
          this.count++;
          this.notify();
        });
      }
    }

    const resource = manager.createEntity('StaffingResource', {
      id: crypto.randomUUID(),
      firstName: 'Steven',
      lastName: 'Buchanan',
    }) as Entity & { id: string };
    const staffingResource = Object.assign(resource, {
      addAddress: (type: { id: string }) =>
        manager.createEntity('Address', {
          id: crypto.randomUUID(),
          addressTypeId: type.id,
          staffingResourceId: resource.id,
        }),
    });

    // The fields use the validation framework's `ValidationForm`; entities supply their own type.
    const validation = createValidationService({ modelTypeResolvers: [breezeModelType] });

    const { container } = renderWithProviders(
      <ValidationProvider service={validation}>
        <ResourceAddressList
          staffingResource={staffingResource as unknown as StaffingResource}
          readOnly={false}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );

    return { rows: () => container.querySelectorAll('.address').length };
  }

  it('shows an address added after the type dialog, without another event', async () => {
    const { rows } = setUp();
    expect(rows()).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Add' }));

    await waitFor(() => expect(rows()).toBe(1));
  });

  /**
   * The messages above the cards: the resource's errors of the `addresses` group, "at least one
   * address" and "one address per type", which is one message however many addresses share a type.
   * With the server's rules and the manager as the entity store, as on the resource screen.
   */
  describe('the address rules above the cards', () => {
    function setUpWithRules() {
      const manager = newTestManager();
      setDisplayNames(manager.metadataStore);
      const serverRules = Object.fromEntries(
        Object.entries(rules).filter(([key]) => !key.startsWith('$')),
      ) as ModelValidationMetadataMap;
      const validation = createValidationService({
        metadata: [serverRules, displayNameMetadata(manager.metadataStore)],
        ...expressionFunctions,
        validators: [breezeValidator],
        modelTypeResolvers: [breezeModelType],
        entityStore: breezeEntityStore(manager),
      });
      installBreezeValidators(manager.metadataStore, validation);

      class TestUnitOfWork extends ChangeNotifier {
        private count = 0;
        readonly version = () => this.count;
        readonly addressTypes = { allInCache: () => [] };
        readonly states = { allInCache: () => [] };
        constructor() {
          super();
          manager.entityChanged.subscribe(() => {
            this.count++;
            this.notify();
          });
        }
      }

      const resource = manager.createEntity('StaffingResource', {
        id: crypto.randomUUID(),
        firstName: 'Steven',
        lastName: 'Buchanan',
        summary: 'A summary.',
      }) as Entity & { id: string };
      const addAddress = (addressTypeId: string) =>
        manager.createEntity('Address', {
          id: crypto.randomUUID(),
          addressTypeId,
          staffingResourceId: resource.id,
          stateId: crypto.randomUUID(),
        });

      const { container } = renderWithProviders(
        <ValidationProvider service={validation}>
          <ResourceAddressList
            staffingResource={resource as unknown as StaffingResource}
            readOnly={false}
            unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
          />
        </ValidationProvider>,
      );
      const messages = () => [...container.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim());
      return { addAddress, messages };
    }

    it('shows "at least one address" until there is one', async () => {
      const { addAddress, messages } = setUpWithRules();
      await waitFor(() => expect(messages()).toEqual(['A staffing resource must have at least one address']));

      act(() => void addAddress(crypto.randomUUID()));
      await waitFor(() => expect(messages()).toEqual([]));
    });

    it('shows "one per type" once, however many addresses share a type', async () => {
      const { addAddress, messages } = setUpWithRules();
      const home = crypto.randomUUID();
      const duplicate = ['A staffing resource must have only one address per type'];
      let second!: Entity;
      let third!: Entity;
      act(() => {
        addAddress(home);
        second = addAddress(home);
        third = addAddress(home);
      });
      await waitFor(() => expect(messages()).toEqual(duplicate));

      act(() => third.entityAspect.setDeleted());
      await waitFor(() => expect(messages()).toEqual(duplicate));

      act(() => void second.setProperty('addressTypeId', crypto.randomUUID()));
      await waitFor(() => expect(messages()).toEqual([]));
    });
  });
});
