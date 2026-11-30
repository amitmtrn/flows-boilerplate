import defaultMongoose from 'mongoose';
import type { Models } from '@type/common';
import { buildAccountModel } from './Account';
import { buildBookingModel } from './Booking';
import { buildNoteModel } from './Note';

/** Compiles every model (reusing already-compiled ones). No connection is needed. */
export function buildModels(mongoose: typeof defaultMongoose = defaultMongoose): Models {
    return {
        Account: buildAccountModel(mongoose),
        Note: buildNoteModel(mongoose),
        Booking: buildBookingModel(mongoose),
    };
}
