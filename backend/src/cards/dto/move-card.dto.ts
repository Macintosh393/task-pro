import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class MoveCardDto {
  @ApiProperty({ format: 'uuid' })
  @IsUUID()
  targetColumnId: string;
}
