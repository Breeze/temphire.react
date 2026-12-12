import { ValidationForm, useEntityStoreValidation, useShownErrors } from 'ideablade-validation/react';
import { Alert, Button } from '@mantine/core';
import { IconPlus } from '@tabler/icons-react';

import { RateType } from '../../core/model';
import { useUnitOfWork } from '../../core/hooks/use-unit-of-work';
import { inSavedOrder } from '../../core/saved-order';
import { openDialog } from '../../core/services/dialog.service';
import { EntityNumberInput } from '../../core/validation/EntityFields';
import { ItemSelector } from '../ItemSelector';
import type { SectionProps } from '../ResourceDetail';
import './ResourceRates.css';

/**
 * The resource's rate card, one row per rate type, sorted by the type's sequence.
 *
 * Port of the Angular client's `resource-mgt/sections/resource-rates.component.ts` (and before it
 * of `StaffingResourceRatesViewModel.cs`).
 */
export function ResourceRates({ staffingResource, readOnly, unitOfWork }: SectionProps) {
  useUnitOfWork(unitOfWork);

  /** Port of the `RatesSorted` property.  A new rate stays last until it is saved, like a new skill. */
  const sortedRates = inSavedOrder(
    staffingResource.rates ?? [],
    'rateType',
    (a, b) => (a?.sequence ?? 0) - (b?.sequence ?? 0),
    'last',
  );

  /**
   * The resource's broken rules of the `rates` group, "one rate per type", shown above the rows;
   * see the address list.
   */
  const validation = useEntityStoreValidation();
  const ruleErrors = useShownErrors(
    staffingResource,
    (validation?.validationErrors ?? []).filter(
      (error) => error.model === staffingResource && error.group === 'rates',
    ),
  );

  /** Port of `StaffingResourceRatesViewModel.Add`. */
  async function add(): Promise<void> {
    if (readOnly) {
      return;
    }

    const rateType = await openDialog<RateType>(
      (close) => (
        <ItemSelector
          prompt="Select type:"
          items={unitOfWork.rateTypes.allInCache('displayName')}
          label={(type) => type.displayName}
          onClose={close}
        />
      ),
      { title: 'Add a rate', size: '24rem' },
    );
    if (!rateType) {
      return; // cancelled
    }
    staffingResource.addRate(rateType);
  }

  return (
    <>
      <h3 className="temphire-section-heading">Rates:</h3>

      <div className="rates">
        <Button
          size="xs"
          variant="outline"
          leftSection={<IconPlus size={14} />}
          disabled={readOnly}
          onClick={() => void add()}
        >
          Add
        </Button>

        {ruleErrors.map((error) => (
          <Alert key={error.key} color="red" variant="light" p="xs">
            {error.errorMessage}
          </Alert>
        ))}

        {sortedRates.length === 0 ? (
          <p className="rates__empty">
            No rates found. Please add a rate by clicking the 'Add' button.
          </p>
        ) : (
          <div className="rates__list">
            {sortedRates.map((rate) => (
              // Validates the rate as a whole; the amount shows the errors about it.
              <ValidationForm key={rate.id} model={rate}>
                <div className="rates__row">
                  <span className="rates__type">{rate.rateType?.displayName}</span>
                  <EntityNumberInput
                    className="rates__amount"
                    aria-label={`${rate.rateType?.displayName ?? ''} rate`}
                    entity={rate}
                    property="amount"
                    prefix="$"
                    thousandSeparator=","
                    decimalScale={2}
                    fixedDecimalScale
                    hideControls
                    readOnly={readOnly}
                  />
                  <Button
                    size="xs"
                    color="red"
                    variant="subtle"
                    disabled={readOnly}
                    onClick={() => staffingResource.deleteRate(rate)}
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
