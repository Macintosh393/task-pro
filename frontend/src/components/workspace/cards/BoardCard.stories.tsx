import type { Meta, StoryObj } from '@storybook/react-vite';

import { BoardCard } from './BoardCard';

const meta = {
  title: 'Workspace/Board Card',
  component: BoardCard,
  decorators: [
    (Story) => (
      <main className="w-full max-w-[334px]">
        <h2 className="sr-only">Column</h2>
        <Story />
      </main>
    ),
  ],
  parameters: {
    design: {
      type: 'figma',
      url: 'https://www.figma.com/design/t0eIVx06rFihnswWhS8Q2V/?node-id=1058-1915',
    },
  },
  args: {
    title: 'The Watch Spot Design',
    description:
      'Create a visually stunning and eye-catching watch dial design that embodies our brand’s essence of sleek aesthetics and modern elegance.',
    priority: 'low',
    deadline: '2023-05-12',
    today: '2023-05-13',
  },
} satisfies Meta<typeof BoardCard>;

export default meta;
type Story = StoryObj<typeof meta>;

export const Default: Story = {};
export const DueToday: Story = { args: { today: '2023-05-12', priority: 'high' } };
export const LongText: Story = {
  args: {
    title: 'Review the design and share the final accessibility findings with the project team',
    description: 'LongUnbrokenDescription'.repeat(15),
    priority: 'none',
  },
};
