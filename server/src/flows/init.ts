/**
 * ╔══════════════════════════════════════════════════════════════════════════╗
 * ║  INIT.TS                                                     — FLOW MAP  ║
 * ╠══════════════════════════════════════════════════════════════════════════╣
 * ║                                                                          ║
 * ║  ACTIONS:                                                                ║
 * ║    • connectToDatabase    open the mongo connection                      ║
 * ║    • addModulesToRef      expose mongoose/crypto + services on `ref`     ║
 * ║                                                                          ║
 * ║  NOTE: the framework CONCATENATES every flow whose name contains "init"  ║
 * ║  into this one flow. That is how each src/flows/models/<Name>/init.ts    ║
 * ║  fragment gets executed — there is no explicit model loader anywhere.    ║
 * ║  The merge order is NOT deterministic, so no init fragment may depend    ║
 * ║  on another having run first.                                            ║
 * ║                                                                          ║
 * ╚══════════════════════════════════════════════════════════════════════════╝
 */
import crypto from 'node:crypto';
import mongoose from 'mongoose';
import { logger } from '@actions/lib/logger';

export default [
    connectToDatabase,
    addModulesToRef,
];

async function connectToDatabase(data: {}) {
    const mongoUri = process.env.MONGODB_URI || 'mongodb://localhost:27017/flows-boilerplate';

    try {
        await mongoose.connect(mongoUri);
        logger.info('mongo connected', { database: mongoose.connection.name });
    } catch (error) {
        logger.error('mongo connection failed', { message: (error as Error).message });
        throw error;
    }

    return data;
}

async function addModulesToRef(data: {}, ref: any) {
    ref.module = { mongoose, crypto };

    // Register long-lived clients (payment gateways, mail, queues) here so actions can reach
    // them through `unsafe.services` instead of constructing one per request.
    ref.services = Object.freeze({});

    return data;
}
