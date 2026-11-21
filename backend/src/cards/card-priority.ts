export const cardPriorities = ['none', 'low', 'medium', 'high'] as const;
export type CardPriority = (typeof cardPriorities)[number];
