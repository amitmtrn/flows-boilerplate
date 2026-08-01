/**
 * Applies pending schema migrations.
 *
 * Run:  npm run migrate
 *
 * Migrations are plain async functions with a stable `name`. Applied names are recorded in the
 * `migrations` collection so each one runs exactly once. Add new entries to the end of the array
 * — never edit or reorder an entry that has already shipped.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Flows } from '@codeinkit/flows';
import mongoose from 'mongoose';
import type { UnsafeContext } from '@type/common';

interface Migration {
  name: string;
  up: (unsafe: UnsafeContext) => Promise<void>;
}

const migrations: Migration[] = [
  {
    name: '001-backfill-note-archived',
    async up(unsafe) {
      const result = await unsafe.models.Note.updateMany(
        { archived: { $exists: false } },
        { $set: { archived: false } },
      );
      console.log(`  updated ${result.modifiedCount} note(s)`);
    },
  },
];

async function bootstrap(): Promise<UnsafeContext> {
  const flows = new Flows();
  await flows.registerFolder(path.join(__dirname, '..', '..', 'server', 'src', 'flows'));

  const unsafe = {} as UnsafeContext;
  await flows.execute('init', { requestId: randomUUID() } as any, unsafe);

  return unsafe;
}

async function migrate() {
  const unsafe = await bootstrap();
  const applied = mongoose.connection.collection('migrations');

  for (const migration of migrations) {
    if (await applied.findOne({ name: migration.name })) {
      console.log(`• ${migration.name} — already applied`);
      continue;
    }

    console.log(`▸ ${migration.name}`);
    await migration.up(unsafe);
    await applied.insertOne({ name: migration.name, appliedAt: new Date() });
    console.log(`✔ ${migration.name}`);
  }
}

migrate()
  .then(() => mongoose.disconnect())
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
