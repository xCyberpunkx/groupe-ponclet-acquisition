import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';

import { Company } from './company.entity.js';
import { DemoUser } from './demo-user.entity.js';

@Entity('registry_attempts')
export class RegistryAttempt {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @ManyToOne(() => Company, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'company_id',
    foreignKeyConstraintName: 'fk_registry_attempts_company',
  })
  company!: Company;

  @ManyToOne(() => DemoUser, {
    nullable: true,
    onDelete: 'SET NULL',
  })
  @JoinColumn({
    name: 'requested_by_user_id',
    foreignKeyConstraintName: 'fk_registry_attempts_user',
  })
  requestedByUser!: DemoUser | null;

  @Column({
    type: 'varchar',
    length: 20,
  })
  status!: 'SUCCESS' | 'FAILED';

  @Column({
    name: 'requested_fields',
    type: 'jsonb',
    default: () => "'[]'::jsonb",
  })
  requestedFields!: string[];

  @Column({
    name: 'response_data',
    type: 'jsonb',
    nullable: true,
  })
  responseData!: Record<string, unknown> | null;

  @Column({
    name: 'error_message',
    type: 'text',
    nullable: true,
  })
  errorMessage!: string | null;

  @Column({
    name: 'attempted_at',
    type: 'timestamptz',
    default: () => 'NOW()',
  })
  attemptedAt!: Date;

  @Column({
    name: 'completed_at',
    type: 'timestamptz',
    nullable: true,
  })
  completedAt!: Date | null;
}