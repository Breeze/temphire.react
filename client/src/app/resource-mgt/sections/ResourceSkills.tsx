import { ValidationForm, useEntityStoreValidation, useShownErrors } from 'ideablade-validation/react';
import { Alert, Button } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';

import { useUnitOfWork } from '../../core/hooks/use-unit-of-work';
import { inSavedOrder } from '../../core/saved-order';
import { EntityTextInput } from '../../core/validation/EntityFields';
import type { SectionProps } from '../ResourceDetail';
import './ResourceSkills.css';

/**
 * A flat list of free-text skills, each a text box plus a Delete button.
 *
 * Port of the Angular client's `resource-mgt/sections/resource-skills.component.ts` (and before it
 * of `StaffingResourceSkillsViewModel.cs`).  The list is sorted on every render, but by what is
 * saved (`inSavedOrder`), so a skill stays in place while the user types in it and a save moves it -
 * the WPF view model re-sorted on `SavedMessage`.
 */
export function ResourceSkills({ staffingResource, readOnly, unitOfWork }: SectionProps) {
  useUnitOfWork(unitOfWork);

  /** Port of the `SkillsSorted` property. */
  const skills = inSavedOrder(
    staffingResource.skills ?? [],
    'description',
    (a, b) => (a ?? '').localeCompare(b ?? ''),
    'last',
  );

  /**
   * The resource's broken rules of the `skills` group, "each skill only once", shown above the
   * rows; see the address list.
   */
  const validation = useEntityStoreValidation();
  const ruleErrors = useShownErrors(
    staffingResource,
    (validation?.validationErrors ?? []).filter(
      (error) => error.model === staffingResource && error.group === 'skills',
    ),
  );

  return (
    <>
      <h3 className="temphire-section-heading">Skills:</h3>

      <div className="skills">
        <Button
          size="xs"
          variant="outline"
          leftSection={<IconPlus size={14} />}
          disabled={readOnly}
          onClick={() => staffingResource.addSkill()}
        >
          Add
        </Button>

        {ruleErrors.map((error) => (
          <Alert key={error.key} color="red" variant="light" p="xs">
            {error.errorMessage}
          </Alert>
        ))}

        {skills.length === 0 ? (
          <p className="skills__empty">
            No skills found. Please add a skill by clicking the 'Add' button.
          </p>
        ) : (
          <div className="skills__list">
            {skills.map((skill) => (
              <ValidationForm key={skill.id} model={skill}>
                <div className="skills__row">
                  <EntityTextInput
                    className="skills__input"
                    aria-label="Skill"
                    entity={skill}
                    property="description"
                    readOnly={readOnly}
                  />
                  <Button
                    size="xs"
                    color="red"
                    variant="subtle"
                    disabled={readOnly}
                    onClick={() => staffingResource.deleteSkill(skill)}
                  >
                    Delete
                  </Button>
                </div>
              </ValidationForm>
            ))}
          </div>
        )}
      </div>
    </>
  );
}
