import { ApiProperty } from '@nestjs/swagger';
import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
  UpdateDateColumn,
} from 'typeorm';

import { BoardColumn } from '../../columns/entities/column.entity.js';
import { cardPriorities, type CardPriority } from '../card-priority.js';

@Entity('cards')
@Unique('UQ_cards_column_position', ['columnId', 'position'], { deferrable: 'INITIALLY IMMEDIATE' })
export class Card {
  @ApiProperty({ format: 'uuid' })
  @PrimaryGeneratedColumn('uuid', { primaryKeyConstraintName: 'PK_cards_id' })
  id: string;

  @ApiProperty({ format: 'uuid' })
  @Column({ type: 'uuid' })
  columnId: string;

  @ManyToOne(() => BoardColumn, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'columnId', foreignKeyConstraintName: 'FK_cards_columnId_columns' })
  column: BoardColumn;

  @ApiProperty({ maxLength: 255 })
  @Column({ type: 'varchar', length: 255 })
  title: string;

  @ApiProperty()
  @Column({ type: 'text' })
  description: string;

  @ApiProperty({ enum: cardPriorities })
  @Column({ type: 'enum', enum: cardPriorities, enumName: 'card_priority', default: 'none' })
  priority: CardPriority;

  @ApiProperty({ type: String, format: 'date' })
  @Column({ type: 'date' })
  deadline: string;

  @ApiProperty({ example: 0 })
  @Column({ type: 'integer' })
  position: number;

  @ApiProperty()
  @CreateDateColumn()
  createdAt: Date;

  @ApiProperty()
  @UpdateDateColumn()
  updatedAt: Date;
}
