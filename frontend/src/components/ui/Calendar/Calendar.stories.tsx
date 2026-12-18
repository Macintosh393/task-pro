import { useArgs } from 'storybook/preview-api';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { Calendar } from './Calendar';

const meta = {
  title: 'UI/Calendar',
  component: Calendar,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Month grid with Monday-first weeks (source calendar 233px). Days before `min` or after `max` are disabled; days of the neighbouring months are shown dimmed and are not interactive. Arrow keys move by day/week, Home/End to the week ends, PageUp/PageDown by month (Shift: year); only one day is in the Tab order.',
      },
    },
  },
  args: { value: '2023-03-08', today: '2023-03-08', onChange: fn() },
  argTypes: {
    value: { control: 'text' },
    min: { control: 'text' },
    max: { control: 'text' },
    today: { control: 'text' },
  },
  render: function Controlled(args) {
    const [, updateArgs] = useArgs();
    return (
      <Calendar
        {...args}
        onChange={(value) => {
          args.onChange(value);
          updateArgs({ value });
        }}
      />
    );
  },
} satisfies Meta<typeof Calendar>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const FromToday: Story = { args: { min: '2023-03-08' } };
export const KeyboardSelection: Story = {
  args: { min: '2023-03-08', autoFocus: true },
  play: async ({ canvasElement, args }) => {
    const canvas = within(canvasElement);
    await expect(canvas.getByRole('button', { name: 'Wednesday, March 8, 2023' })).toHaveFocus();
    await expect(canvas.getByRole('button', { name: 'Tuesday, March 7, 2023' })).toBeDisabled();
    await userEvent.keyboard('{ArrowDown}{Enter}');
    await expect(args.onChange).toHaveBeenCalledWith('2023-03-15');
    await userEvent.keyboard('{PageDown}');
    await expect(canvas.getByText('April 2023')).toBeVisible();
  },
};
