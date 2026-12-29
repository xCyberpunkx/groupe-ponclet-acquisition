
import { ApiProperty } from '@nestjs/swagger';

export class ScoringCriterionApiResponseDto {
  @ApiProperty({ format: 'uuid' })
  id!: string;

  @ApiProperty({
    enum: [
      'revenue',
      'employees',
      'naf_code',
      'region',
      'net_result',
    ],
  })
  code!: string;

  @ApiProperty({ example: 'Revenue' })
  label!: string;

  @ApiProperty({ example: 30, minimum: 0, maximum: 100 })
  weight!: number;

  @ApiProperty({
    type: 'object',
    additionalProperties: true,
    description: 'Criterion-specific thresholds and matching rules.',
  })
  configuration!: Record<string, unknown>;

  @ApiProperty({ example: true })
  isActive!: boolean;

  @ApiProperty({ format: 'date-time' })
  updatedAt!: Date;
}

export class ScoringConfigurationApiResponseDto {
  @ApiProperty({ example: 100 })
  totalWeight!: number;

  @ApiProperty({ type: [ScoringCriterionApiResponseDto] })
  criteria!: ScoringCriterionApiResponseDto[];
}
