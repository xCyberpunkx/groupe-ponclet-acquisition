import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Company } from './company.entity.js';

@Entity('score_runs')
export class ScoreRun {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Company, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'company_id',
    foreignKeyConstraintName: 'fk_score_runs_company',
  })
  company!: Company;

  @Column({
    type: 'numeric',
    precision: 5,
    scale: 2,
    nullable: true,
  })
  score!: string | null;

  @Column({
    type: 'numeric',
    precision: 5,
    scale: 2,
  })
  completeness!: string;

  @Column({
    name: 'matching_weight',
    type: 'smallint',
  })
  matchingWeight!: number;

  @Column({
    name: 'known_weight',
    type: 'smallint',
  })
  knownWeight!: number;

  @Column({
    name: 'company_snapshot',
    type: 'jsonb',
  })
  companySnapshot!: Record<string, unknown>;

  @Column({
    name: 'criteria_snapshot',
    type: 'jsonb',
  })
  criteriaSnapshot!: Record<string, unknown>;

  @Column({
    name: 'results_snapshot',
    type: 'jsonb',
  })
  resultsSnapshot!: Record<string, unknown>;

  @Column({
    name: 'calculated_at',
    type: 'timestamptz',
    default: () => 'NOW()',
  })
  calculatedAt!: Date;
}