import {
  Column,
  CreateDateColumn,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';

import { BusinessEntity } from './business-entity.entity.js';

@Entity('companies')
export class Company {
  @PrimaryGeneratedColumn('uuid')
  id!: string;

  @Column({
    type: 'varchar',
    length: 9,
    unique: true,
  })
  siren!: string;

  @Column({
    type: 'varchar',
    length: 255,
  })
  name!: string;

  @ManyToOne(() => BusinessEntity, {
    nullable: false,
    onDelete: 'RESTRICT',
  })
  @JoinColumn({
    name: 'entity_id',
    foreignKeyConstraintName: 'fk_companies_entity',
  })
  entity!: BusinessEntity;

  @Column({
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  revenue!: string | null;

  @Column({
    name: 'employee_count',
    type: 'integer',
    nullable: true,
  })
  employeeCount!: number | null;

  @Column({
    name: 'naf_code',
    type: 'varchar',
    length: 10,
    nullable: true,
  })
  nafCode!: string | null;

  @Column({
    type: 'varchar',
    length: 100,
    nullable: true,
  })
  region!: string | null;

  @Column({
    name: 'net_result',
    type: 'numeric',
    precision: 15,
    scale: 2,
    nullable: true,
  })
  netResult!: string | null;

  @Column({
    name: 'original_data',
    type: 'jsonb',
  })
  originalData!: Record<string, unknown>;

  @Column({
    type: 'jsonb',
  })
  provenance!: Record<string, unknown>;

  @CreateDateColumn({
    name: 'created_at',
    type: 'timestamptz',
  })
  createdAt!: Date;

  @UpdateDateColumn({
    name: 'updated_at',
    type: 'timestamptz',
  })
  updatedAt!: Date;
}