/**
 * Seeds a demo account and a few notes.
 *
 * Run:  npm run seed
 *
 * This is the canonical shape for every maintenance script: `bootPorts()` connects Mongo and
 * builds the ports, then the script works against `ports.models`. No Flows instance is needed.
 */
import { bootPorts } from '@infra/boot';
import { disconnectMongo } from '@infra/mongo';

const DEMO_FIREBASE_UID = 'seed-demo-user';

async function seed() {
  const ports = await bootPorts();
  const { Account, Note } = ports.models;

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
  .then(() => disconnectMongo())
  .then(() => process.exit(0))
  .catch((error) => {
    console.error(error);
    process.exit(1);
  });
