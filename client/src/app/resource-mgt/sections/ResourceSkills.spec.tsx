import { ModelValidationMetadataMap, createValidationService } from 'ideablade-validation';
import { breezeEntityStore, breezeModelType, breezeValidator, installBreezeValidators } from 'ideablade-validation/breeze';
import { ValidationProvider } from 'ideablade-validation/react';
import { act, waitFor } from '@testing-library/react';
import { Entity } from 'breeze-client';

import rules from '../../../../../server/TempHire.Server/Validation/validation.metadata.json';
import { newTestManager, renderWithProviders } from '../../../test-utils';
import type { StaffingResource } from '../../core/model';
import { ChangeNotifier } from '../../core/services/change-notifier';
import type { ResourceMgtUnitOfWork } from '../../core/services/resource-mgt-unit-of-work';
import { expressionFunctions } from '../../core/validation/expression-functions';
import { ResourceSkills } from './ResourceSkills';

describe('ResourceSkills', () => {
  it('shows "each skill only once" above the rows, until the skills are different', async () => {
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
    const addSkill = (description: string) =>
      manager.createEntity('Skill', { id: crypto.randomUUID(), staffingResourceId: resource.id, description });
    addSkill('SQL');
    const second = addSkill('sql');

    const { container } = renderWithProviders(
      <ValidationProvider service={validation}>
        <ResourceSkills
          staffingResource={resource as unknown as StaffingResource}
          readOnly={false}
          unitOfWork={new TestUnitOfWork() as unknown as ResourceMgtUnitOfWork}
        />
      </ValidationProvider>,
    );
    const messages = () => [...container.querySelectorAll('[role="alert"]')].map((alert) => alert.textContent?.trim());
    await waitFor(() => expect(messages()).toEqual(['A staffing resource must have each skill only once']));

    act(() => void second.setProperty('description', 'C#'));
    await waitFor(() => expect(messages()).toEqual([]));
  });
});
