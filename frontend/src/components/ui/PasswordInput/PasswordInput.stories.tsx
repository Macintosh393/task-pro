import { expect, userEvent, within } from 'storybook/test';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { PasswordInput } from './PasswordInput';
import { FormField } from '../FormField';

const meta = {
  title: 'UI/PasswordInput',
  component: PasswordInput,
  tags: ['autodocs'],
  parameters: {
    layout: 'padded',
    docs: {
      description: {
        component:
          'Input with an eye toggle inside the field. The text is hidden by default; the toggle is a named, pressable button that follows the disabled state. Native input props and ref; compose with FormField for label/help/error.',
      },
    },
  },
  args: { placeholder: 'Enter new password', disabled: false, autoComplete: 'new-password' },
  argTypes: {
    variant: { control: 'select', options: ['default', 'subtle'] },
    disabled: { control: 'boolean' },
    placeholder: { control: 'text' },
  },
  decorators: [
    (Story) => (
      <div className="max-w-[420px]">
        <Story />
      </div>
    ),
  ],
  render: (args) => (
    <FormField label="Password" help="At least 8 characters.">
      <PasswordInput {...args} />
    </FormField>
  ),
} satisfies Meta<typeof PasswordInput>;
export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = { args: { defaultValue: 'Secret123' } };
export const Subtle: Story = { args: { variant: 'subtle', defaultValue: 'Secret123' } };
export const Empty: Story = { args: { variant: 'subtle' } };
export const Disabled: Story = { args: { disabled: true, defaultValue: 'Secret123' } };
export const SubtleDisabled: Story = {
  args: { variant: 'subtle', disabled: true, defaultValue: 'Secret123' },
};
export const Error: Story = {
  render: (args) => (
    <FormField label="Password" error="Password must be at least 8 characters.">
      <PasswordInput {...args} />
    </FormField>
  ),
  args: { defaultValue: 'short' },
};
export const Toggle: Story = {
  args: { defaultValue: 'Secret123' },
  play: async ({ canvasElement }) => {
    const canvas = within(canvasElement);
    const field = canvas.getByLabelText('Password');
    await expect(field).toHaveAttribute('type', 'password');
    await userEvent.click(canvas.getByRole('button', { name: 'Show password' }));
    await expect(field).toHaveAttribute('type', 'text');
    await expect(canvas.getByRole('button', { name: 'Hide password' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  },
};
