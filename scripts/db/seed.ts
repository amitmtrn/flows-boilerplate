/**
 * Seeds a demo account and a few notes.
 *
 * Run:  npm run seed
 *
 * This is the canonical shape for every maintenance script: build a Flows instance, register
 * the flows folder, execute `init` (which connects Mongo and registers every model), then work
 * against `unsafe.models`. Never import a model directly — the model classes only exist after
 * `init` has run.
 */
import { randomUUID } from 'node:crypto';
import path from 'node:path';
import { Flows } from '@codeinkit/flows';
import mongoose from 'mongoose';
import type { UnsafeContext } from '@type/common';

const DEMO_FIREBASE_UID = 'seed-demo-user';

async function bootstrap(): Promise<UnsafeContext> {
  const flows = new Flows();
  await flows.registerFolder(path.join(__dirname, '..', '..', 'server', 'src', 'flows'));

  const unsafe = {} as UnsafeContext;
  await flows.execute('init', { requestId: randomUUID() } as any, unsafe);

  return unsafe;
}

async function seed() {
  const unsafe = await bootstrap();
  const { Account, Note } = unsafe.models;

  const account = await Account.findOneAndUpdate(
    { firebaseUid: DEMO_FIREBASE_UID },
    {
      $setOnInsert: {
        firebaseUid: DEMO_FIREBASE_UID,
        email: 'demo@example.com',
        name: 'Demo User',
        role: 'user',
      },
    },
    { new: true, upsert: true },
  );

  console.log(`✔ account ${account.email} (${account._id})`);

  const existing = await Note.countDocuments({ accountId: account._id });
  if (existing > 0) {
    console.log(`• account already has ${existing} note(s) — skipping note seed`);
    return;
  }

  const notes = await Note.insertMany([
    { accountId: account._id, title: 'Welcome', body: 'Your first note.', tags: ['intro'] },
    { accountId: account._id, title: 'Flows', body: 'Each flow is an array of actions.', tags: ['docs'] },
    { accountId: account._id, title: 'Archived example', body: 'Old note.', tags: [], archived: true },
  ]);

  console.log(`✔ inserted ${notes.length} notes`);
}

seed()
  .then(() => mongoose.disconnect())
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
