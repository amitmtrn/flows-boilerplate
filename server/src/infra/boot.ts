/** Connects to Mongo, then builds the ports. Used by index.ts and the seed/migrate scripts. */
import { connectMongo } from './mongo';
import { buildPorts } from './ports';

export async function bootPorts() {
    await connectMongo();
    return buildPorts();
}
