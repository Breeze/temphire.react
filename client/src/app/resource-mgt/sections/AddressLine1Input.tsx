import { useFieldValidation } from 'ideablade-validation/react';
import { Autocomplete } from '@mantine/core';
import { useDebouncedValue } from '@mantine/hooks';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';

import type { Address } from '../../core/model';
import {
  type AddressSuggestions,
  fillAddress,
  noAddressSuggestions,
  suggestAddresses,
} from '../../core/services/address-suggestions';
import { queryKeys } from '../../core/services/query-client';
import { errorProps } from '../../core/validation/EntityFields';

/** How long the user's typing must pause before the suggestions are asked for, as in Angular. */
const DELAY_MS = 300;

/** The fewest characters worth asking about; the server asks for no fewer. */
const MIN_LENGTH = 3;

/**
 * Writes what the user typed to the entity, which stays the source of truth.  Outside the
 * component, as `EntityFields` writes its fields: the React Compiler treats props as values not to
 * change during render, and the entity is changed in an event handler, not during render.
 */
function writeAddress1(address: Address, value: string): void {
  address.address1 = value;
}

/**
 * Address 1, with address completion: as the user types, it suggests U.S. addresses that start that
 * way, and picking one fills the address form (`fillAddress`).
 *
 * Port of the Angular client's `p-autocomplete` in `resource-address.component.html`.  Mantine's
 * `Autocomplete` shows the suggestions; this asks for them after a pause in the typing (Mantine's
 * `useDebouncedValue`), with TanStack Query's `useQuery`, which keeps only the answer to the latest
 * text and remembers earlier answers for a few minutes.  It shows the data's credit under the field
 * while there are suggestions.  Like `EntityTextInput`, it writes what the user types to the entity
 * and reports its touches.
 */
export function AddressLine1Input({
  id,
  address,
  stateIds,
  readOnly,
}: {
  id: string;
  address: Address;
  /** The states the app has, so a suggestion's state can be checked against them. */
  stateIds: readonly string[];
  readOnly: boolean;
}) {
  const field = useFieldValidation('address1');
  /** What to suggest addresses for: the typed text, trimmed; empty once one is picked. */
  const [text, setText] = useState('');
  /** `text`, once the typing has paused for `DELAY_MS`. */
  const [pausedText] = useDebouncedValue(text, DELAY_MS);

  const { data } = useQuery({
    queryKey: queryKeys.addressSuggestions(pausedText),
    queryFn: () => suggestAddresses(pausedText),
    enabled: !readOnly && pausedText.length >= MIN_LENGTH,
    // The suggestions for the previous text stay until the new ones arrive.
    placeholderData: keepPreviousData,
    // The addresses that start a given way don't change from one minute to the next.
    staleTime: 5 * 60_000,
  });

  // None at once when the text gets too short or one is picked, without waiting for the pause.
  const found: AddressSuggestions =
    !readOnly && text.length >= MIN_LENGTH ? (data ?? noAddressSuggestions) : noAddressSuggestions;

  function typed(value: string): void {
    // Picking a suggestion reports its label as the value too: that one is `picked`'s to handle.
    if (found.suggestions.some((suggestion) => suggestion.label === value)) {
      return;
    }

    writeAddress1(address, value);
    field.markTouched();
    setText(value.trim());
  }

  function picked(label: string): void {
    const suggestion = found.suggestions.find((s) => s.label === label);
    if (suggestion) {
      fillAddress(address, suggestion, stateIds);
      field.markTouched();
      // Done with these, and with their credit.  Mantine reports the label as the new value in the
      // same event; `typed` still sees these suggestions then, and leaves the label alone.
      setText('');
    }
  }

  return (
    <Autocomplete
      id={id}
      {...errorProps(field.messages)}
      value={address.address1 ?? ''}
      onChange={typed}
      onOptionSubmit={picked}
      onBlur={field.markTouched}
      readOnly={readOnly}
      // The server has matched already; Mantine's own filter would hide what it found.
      data={[...new Set(found.suggestions.map((s) => s.label))]}
      filter={({ options }) => options}
      description={found.suggestions.length > 0 ? found.attribution : undefined}
      inputWrapperOrder={['label', 'input', 'description', 'error']}
      comboboxProps={{ withinPortal: true }}
    />
  );
}
