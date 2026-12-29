import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DataSource } from 'typeorm';

const currentDirectory = dirname(fileURLToPath(import.meta.url));

function requiredEnv(name: string): string {
  const value = process.env[name];

  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }

  return value;
}

const databasePort = Number(requiredEnv('DB_PORT'));

if (
  !Number.isInteger(databasePort) ||
  databasePort < 1 ||
  databasePort > 65535
) {
  throw new Error('DB_PORT must be a valid port number.');
}

export default new DataSource({
  type: 'postgres',

  host: requiredEnv('DB_HOST'),
  port: databasePort,
  username: requiredEnv('DB_USERNAME'),
  password: requiredEnv('DB_PASSWORD'),
  database: requiredEnv('DB_DATABASE'),

  synchronize: false,

  logging: false,

  entities: [
  join(currentDirectory, '..', 'entities', '*.entity.js'),
],

  migrations: [
    join(currentDirectory, 'migrations', '*.js'),
  ],

  migrationsTableName: 'typeorm_migrations',

  migrationsRun: false,
});