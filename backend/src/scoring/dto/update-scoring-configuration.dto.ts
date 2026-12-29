
import { Type } from 'class-transformer';

import {
  ArrayMaxSize,
  ArrayMinSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsNotEmpty,
  IsObject,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

import { ApiProperty } from '@nestjs/swagger';

import type { CriterionCode } from '../scoring.types.js';

const ALLOWED_CRITERIA: CriterionCode[] = [
  'revenue',
  'employees',
  'naf_code',
  'region',
  'net_result',
];

export class UpdateScoringCriterionDto {
  @ApiProperty({
    enum: ALLOWED_CRITERIA,
    example: 'revenue',
  })
  @IsIn(ALLOWED_CRITERIA)
  code!: CriterionCode;

  @ApiProperty({
    example: 'Revenue',
    maxLength: 100,
  })
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  label!: string;

  @ApiProperty({
    example: 30,
    minimum: 0,
    maximum: 100,
  })
  @IsInt()
  @Min(0)
  @Max(100)
  weight!: number;

  @ApiProperty({
  type: 'object',
  additionalProperties: true,
  example: {
    min: 500000,
    max: 2000000,
    inclusive: true,
  },
})
  @IsObject()
  configuration!: Record<string, unknown>;
}

export class UpdateScoringConfigurationDto {
  @ApiProperty({
    type: [UpdateScoringCriterionDto],
    minItems: 5,
    maxItems: 5,
  })
  @IsArray()
  @ArrayMinSize(5)
  @ArrayMaxSize(5)
  @ArrayUnique(
    (criterion: UpdateScoringCriterionDto) => criterion.code,
  )
  @ValidateNested({ each: true })
  @Type(() => UpdateScoringCriterionDto)
  criteria!: UpdateScoringCriterionDto[];
}
