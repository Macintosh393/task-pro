import { MigrationInterface, QueryRunner } from 'typeorm';

export class AddCards1795305600000 implements MigrationInterface {
  name = 'AddCards1795305600000';

  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "card_priority" AS ENUM ('none', 'low', 'medium', 'high')`);
    await queryRunner.query(`
      CREATE TABLE "cards" (
        "id" uuid NOT NULL DEFAULT gen_random_uuid(),
        "columnId" uuid NOT NULL,
        "title" varchar(255) NOT NULL,
        "description" text NOT NULL,
        "priority" "card_priority" NOT NULL DEFAULT 'none',
        "deadline" date NOT NULL,
        "position" integer NOT NULL,
        "createdAt" TIMESTAMP NOT NULL DEFAULT now(),
        "updatedAt" TIMESTAMP NOT NULL DEFAULT now(),
        CONSTRAINT "PK_cards_id" PRIMARY KEY ("id"),
        CONSTRAINT "FK_cards_columnId_columns" FOREIGN KEY ("columnId") REFERENCES "columns"("id") ON DELETE CASCADE,
        CONSTRAINT "UQ_cards_column_position" UNIQUE ("columnId", "position") DEFERRABLE INITIALLY IMMEDIATE
      )
    `);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "cards"`);
    await queryRunner.query(`DROP TYPE "card_priority"`);
  }
}
