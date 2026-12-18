import { useArgs } from 'storybook/preview-api';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, fn, userEvent, within } from 'storybook/test';
import { FormField } from '../FormField';
import { DatePicker } from './DatePicker';

const meta = {
  title: 'UI/DatePicker',
  component: DatePicker,
  tags: ['autodocs'],
  parameters: {
    docs: {
      description: {
        component:
          'Deadline field of the card modals: a text button ("Today, March 8") that opens a Calendar below it, or above when there is no room. Inside FormField the visible label names it. Choosing a day, Escape, a click outside or moving focus away close the calendar; Escape is cancelled so a surrounding Modal stays open, and a press on a dialog backdrop only closes the calendar.',
      },
    },
  },
  args: {
    value: '2023-03-08',
    today: '2023-03-08',
    min: '2023-03-08',
    disabled: false,
    onChange: fn(),
  },
  argTypes: {
    value: { control: 'text' },
    min: { control: 'text' },
    today: { control: 'text' },
    disabled: { control: 'boolean' },
  },
  render: function Controlled(args) {
    const [, updateArgs] = useArgs();
    return (
      <FormField label="Deadline" labelClassName="text-xs/[18px] font-normal text-control-muted">
        <DatePicker
          {...args}
          onChange={(value) => {
            args.onChange(value);
            updateArgs({ value });
          }}
        />
      </FormField>
    );
  },
} satisfies Meta<typeof DatePicker>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const OtherDay: Story = { args: { value: '2023-03-15' } };
export const Disabled: Story = { args: { disabled: true } };
export const ChooseWithKeyboard: Story = {
  play: async ({ canvasElement, args }) => {
    const page = within(canvasElement.ownerDocument.body);
    const trigger = page.getByRole('button', { name: 'Deadline Today, March 8' });
    await userEvent.click(trigger);
    await expect(page.getByRole('dialog', { name: 'Choose a date' })).toBeVisible();
    await userEvent.keyboard('{ArrowRight}{Enter}');
    await expect(args.onChange).toHaveBeenCalledWith('2023-03-09');
    await expect(trigger).toHaveFocus();
    await expect(trigger).toHaveTextContent('Thursday, March 9');
  },
};
