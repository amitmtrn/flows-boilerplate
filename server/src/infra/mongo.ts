/** Mongo connection lifecycle. Called from `boot.ts` only. */
import mongoose from 'mongoose';
import { logger } from './logger';

export async function connectMongo(): Promise<void> {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/flows-boilerplate';

    try {
        await mongoose.connect(mongoUri);
        logger.info('mongo connected', { database: mongoose.connection.name });
    } catch (error) {
        logger.error('mongo connection failed', { message: (error as Error).message });
        throw error;
    }
}

export async function disconnectMongo(): Promise<void> {
    await mongoose.disconnect();
}
