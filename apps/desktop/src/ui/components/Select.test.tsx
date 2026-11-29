import { useState } from 'react';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { Select } from './Select';

afterEach(cleanup);

function Example() {
  const [value, setValue] = useState('all');
  return (
    <Select
      label="卡池"
      value={value}
      onValueChange={setValue}
      options={[
        { value: 'all', label: '全部卡池' },
        { value: 'disabled', label: '未开放', disabled: true },
        { value: 'featured', label: '特许寻访' },
      ]}
    />
  );
}

it('opens by keyboard, selects an option and restores trigger focus', async () => {
  render(<Example />);
  const trigger = screen.getByRole('combobox', { name: '卡池' });
  trigger.focus();
  fireEvent.keyDown(trigger, { key: 'Enter' });
  const option = await screen.findByRole('option', { name: '特许寻访' });
  expect(screen.getByRole('option', { name: '未开放' }).getAttribute('aria-disabled')).toBe('true');
  fireEvent.click(option);
  await waitFor(() => expect(trigger.textContent).toBe('特许寻访'));
  await waitFor(() => expect(document.activeElement).toBe(trigger));
  fireEvent.keyDown(trigger, { key: 'ArrowDown' });
  fireEvent.keyDown(await screen.findByRole('listbox'), { key: 'Escape' });
  await waitFor(() => expect(screen.queryByRole('listbox')).toBeNull());
  expect(trigger.textContent).toBe('特许寻访');
});

it('does not open a disabled select', () => {
  render(<Select aria-label="账号" value="" disabled onValueChange={() => {}} options={[]} />);
  const trigger = screen.getByRole<HTMLButtonElement>('combobox', { name: '账号' });
  expect(trigger.disabled).toBe(true);
  fireEvent.click(trigger);
  expect(screen.queryByRole('listbox')).toBeNull();
});
