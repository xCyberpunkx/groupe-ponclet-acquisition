import type { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateInitialSchema1798502400000
  implements MigrationInterface
{
  async up(queryRunner: QueryRunner): Promise<void> {

    // ==========================================
    // 1. ENTITIES
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "entities" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "name" VARCHAR(100) NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT "pk_entities" PRIMARY KEY ("id"),
        CONSTRAINT "uq_entities_name" UNIQUE ("name")
      )
    `);


    // ==========================================
    // 2. DEMO USERS
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "demo_users" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "username" VARCHAR(50) NOT NULL,
        "display_name" VARCHAR(100) NOT NULL,
        "entity_id" UUID NOT NULL,
        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT "pk_demo_users" PRIMARY KEY ("id"),
        CONSTRAINT "uq_demo_users_username" UNIQUE ("username"),

        CONSTRAINT "fk_demo_users_entity"
          FOREIGN KEY ("entity_id")
          REFERENCES "entities" ("id")
          ON UPDATE RESTRICT
          ON DELETE RESTRICT
      )
    `);


    // ==========================================
    // 3. COMPANIES
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "companies" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "siren" VARCHAR(9) NOT NULL,
        "name" VARCHAR(255) NOT NULL,
        "entity_id" UUID NOT NULL,

        "revenue" NUMERIC(15, 2),
        "employee_count" INTEGER,
        "naf_code" VARCHAR(10),
        "region" VARCHAR(100),
        "net_result" NUMERIC(15, 2),

        "original_data" JSONB NOT NULL DEFAULT '{}'::jsonb,
        "provenance" JSONB NOT NULL DEFAULT '{}'::jsonb,

        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT "pk_companies" PRIMARY KEY ("id"),
        CONSTRAINT "uq_companies_siren" UNIQUE ("siren"),

        CONSTRAINT "ck_companies_siren"
          CHECK ("siren" ~ '^[0-9]{9}$'),

        CONSTRAINT "ck_companies_revenue"
          CHECK ("revenue" IS NULL OR "revenue" >= 0),

        CONSTRAINT "ck_companies_employee_count"
          CHECK ("employee_count" IS NULL OR "employee_count" >= 0),

        CONSTRAINT "ck_companies_original_data"
          CHECK (jsonb_typeof("original_data") = 'object'),

        CONSTRAINT "ck_companies_provenance"
          CHECK (jsonb_typeof("provenance") = 'object'),

        CONSTRAINT "fk_companies_entity"
          FOREIGN KEY ("entity_id")
          REFERENCES "entities" ("id")
          ON UPDATE RESTRICT
          ON DELETE RESTRICT
      )
    `);


    // ==========================================
    // 4. SCORING CRITERIA
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "scoring_criteria" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "code" VARCHAR(50) NOT NULL,
        "label" VARCHAR(100) NOT NULL,
        "weight" SMALLINT NOT NULL,
        "configuration" JSONB NOT NULL,
        "is_active" BOOLEAN NOT NULL DEFAULT TRUE,

        "created_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "updated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT "pk_scoring_criteria" PRIMARY KEY ("id"),
        CONSTRAINT "uq_scoring_criteria_code" UNIQUE ("code"),

        CONSTRAINT "ck_scoring_criteria_weight"
          CHECK ("weight" BETWEEN 0 AND 100),

        CONSTRAINT "ck_scoring_criteria_configuration"
          CHECK (jsonb_typeof("configuration") = 'object')
      )
    `);


    // ==========================================
    // 5. HISTORICAL SCORE RUNS
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "score_runs" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "company_id" UUID NOT NULL,

        "score" NUMERIC(5, 2),
        "completeness" NUMERIC(5, 2) NOT NULL,

        "matching_weight" SMALLINT NOT NULL,
        "known_weight" SMALLINT NOT NULL,

        "company_snapshot" JSONB NOT NULL,
        "criteria_snapshot" JSONB NOT NULL,
        "results_snapshot" JSONB NOT NULL,

        "calculated_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),

        CONSTRAINT "pk_score_runs" PRIMARY KEY ("id"),

        CONSTRAINT "ck_score_runs_score"
          CHECK ("score" IS NULL OR "score" BETWEEN 0 AND 100),

        CONSTRAINT "ck_score_runs_completeness"
          CHECK ("completeness" BETWEEN 0 AND 100),

        CONSTRAINT "ck_score_runs_matching_weight"
          CHECK ("matching_weight" BETWEEN 0 AND 100),

        CONSTRAINT "ck_score_runs_known_weight"
          CHECK ("known_weight" BETWEEN 0 AND 100),

        CONSTRAINT "ck_score_runs_weights"
          CHECK ("matching_weight" <= "known_weight"),

        CONSTRAINT "ck_score_runs_empty_score"
          CHECK (
            ("known_weight" = 0 AND "score" IS NULL)
            OR
            ("known_weight" > 0 AND "score" IS NOT NULL)
          ),

        CONSTRAINT "ck_score_runs_company_snapshot"
          CHECK (jsonb_typeof("company_snapshot") = 'object'),

        CONSTRAINT "ck_score_runs_criteria_snapshot"
          CHECK (jsonb_typeof("criteria_snapshot") = 'object'),

        CONSTRAINT "ck_score_runs_results_snapshot"
          CHECK (jsonb_typeof("results_snapshot") = 'object'),

        CONSTRAINT "fk_score_runs_company"
          FOREIGN KEY ("company_id")
          REFERENCES "companies" ("id")
          ON UPDATE RESTRICT
          ON DELETE RESTRICT
      )
    `);


    // ==========================================
    // 6. REGISTRY ATTEMPTS
    // ==========================================

    await queryRunner.query(`
      CREATE TABLE "registry_attempts" (
        "id" UUID NOT NULL DEFAULT gen_random_uuid(),
        "company_id" UUID NOT NULL,
        "requested_by_user_id" UUID,

        "status" VARCHAR(20) NOT NULL,
        "requested_fields" JSONB NOT NULL DEFAULT '[]'::jsonb,
        "response_data" JSONB,
        "error_message" TEXT,

        "attempted_at" TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        "completed_at" TIMESTAMPTZ,

        CONSTRAINT "pk_registry_attempts" PRIMARY KEY ("id"),

        CONSTRAINT "ck_registry_attempts_status"
          CHECK ("status" IN ('SUCCESS', 'FAILED')),

        CONSTRAINT "ck_registry_attempts_fields"
          CHECK (jsonb_typeof("requested_fields") = 'array'),

        CONSTRAINT "ck_registry_attempts_response"
          CHECK (
            "response_data" IS NULL
            OR jsonb_typeof("response_data") = 'object'
          ),

        CONSTRAINT "ck_registry_attempts_timestamps"
          CHECK (
            "completed_at" IS NULL
            OR "completed_at" >= "attempted_at"
          ),

        CONSTRAINT "fk_registry_attempts_company"
          FOREIGN KEY ("company_id")
          REFERENCES "companies" ("id")
          ON UPDATE RESTRICT
          ON DELETE RESTRICT,

        CONSTRAINT "fk_registry_attempts_user"
          FOREIGN KEY ("requested_by_user_id")
          REFERENCES "demo_users" ("id")
          ON UPDATE RESTRICT
          ON DELETE SET NULL
      )
    `);


    // ==========================================
    // 7. INDEXES
    // ==========================================

    await queryRunner.query(`
      CREATE INDEX "idx_demo_users_entity_id"
      ON "demo_users" ("entity_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_companies_entity_id"
      ON "companies" ("entity_id")
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_score_runs_company_calculated"
      ON "score_runs" ("company_id", "calculated_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX "idx_registry_attempts_company_attempted"
      ON "registry_attempts" ("company_id", "attempted_at" DESC)
    `);


    // ==========================================
    // 8. INITIAL ENTITIES
    // ==========================================

    await queryRunner.query(`
      INSERT INTO "entities" ("name")
      VALUES ('Horus'), ('Strong')
    `);


    // ==========================================
    // 9. INITIAL DEMO USERS
    // ==========================================

    await queryRunner.query(`
      INSERT INTO "demo_users" ("username", "display_name", "entity_id")
      SELECT
        'horus',
        'Horus Demo User',
        "id"
      FROM "entities"
      WHERE "name" = 'Horus'
    `);

    await queryRunner.query(`
      INSERT INTO "demo_users" ("username", "display_name", "entity_id")
      SELECT
        'strong',
        'Strong Demo User',
        "id"
      FROM "entities"
      WHERE "name" = 'Strong'
    `);


    // ==========================================
    // 10. INITIAL SCORING CONFIGURATION
    // ==========================================

    await queryRunner.query(`
      INSERT INTO "scoring_criteria"
        ("code", "label", "weight", "configuration")
      VALUES
        (
          'revenue',
          'Revenue',
          30,
          '{"min": 500000, "max": 2000000, "inclusive": true}'::jsonb
        ),
        (
          'employees',
          'Employees',
          20,
          '{"min": 5, "max": 30, "inclusive": true}'::jsonb
        ),
        (
          'naf_code',
          'NAF Code',
          25,
          '{"prefixes": ["62", "63"]}'::jsonb
        ),
        (
          'region',
          'Region',
          15,
          '{"equals": "Grand Est"}'::jsonb
        ),
        (
          'net_result',
          'Net Result',
          10,
          '{"operator": "greater_than", "value": 0}'::jsonb
        )
    `);


    // ==========================================
    // 11. PROTECT HISTORICAL CALCULATIONS
    // ==========================================

    await queryRunner.query(`
      CREATE FUNCTION ponclet_reject_score_run_mutation()
      RETURNS TRIGGER
      LANGUAGE plpgsql
      AS $$
      BEGIN
        RAISE EXCEPTION 'Historical score runs are immutable.';
      END;
      $$
    `);

    await queryRunner.query(`
      CREATE TRIGGER "trg_score_runs_immutable"
      BEFORE UPDATE OR DELETE ON "score_runs"
      FOR EACH ROW
      EXECUTE FUNCTION ponclet_reject_score_run_mutation()
    `);
  }


  // ==========================================
  // REVERSE THE MIGRATION
  // ==========================================

  async down(queryRunner: QueryRunner): Promise<void> {

    // Remove dependent tables first.

    await queryRunner.query(`
      DROP TABLE IF EXISTS "registry_attempts"
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "score_runs"
    `);

    await queryRunner.query(`
      DROP FUNCTION IF EXISTS ponclet_reject_score_run_mutation()
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "scoring_criteria"
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "companies"
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "demo_users"
    `);

    await queryRunner.query(`
      DROP TABLE IF EXISTS "entities"
    `);
  }
}