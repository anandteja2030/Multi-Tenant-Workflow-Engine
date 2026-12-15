import mongoose from 'mongoose';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import {
  DatabaseConfigurationError,
  DatabaseConnectionError,
  DatabaseNotConnectedError,
} from '../shared/errors/index.js';
import { createModels } from './models.js';

const DB_NAME_PATTERN = /^[A-Za-z0-9_-]{1,63}$/;
const MONGO_URI_PATTERN = /^mongodb(?:\+srv)?:\/\//;
const CONNECTED_STATE = 1;

let database = null;
let connecting = null;

function resolveMongoConfig(options = {}) {
  const uri = options.uri ?? env.MONGODB_URI;
  const dbName = options.dbName ?? env.MONGODB_DB_NAME;

  if (typeof uri !== 'string' || uri.trim() === '') {
    throw new DatabaseConfigurationError('MONGODB_URI is required to connect to MongoDB.');
  }

  if (!MONGO_URI_PATTERN.test(uri.trim())) {
    throw new DatabaseConfigurationError(
      'MONGODB_URI must start with mongodb:// or mongodb+srv://.',
    );
  }

  if (typeof dbName !== 'string' || !DB_NAME_PATTERN.test(dbName.trim())) {
    throw new DatabaseConfigurationError('MONGODB_DB_NAME is invalid.');
  }

  return { uri: uri.trim(), dbName: dbName.trim() };
}

/**
 * Connects one Mongoose connection to the single approved database
 * (workflow_engine by default) and builds the models and indexes on it.
 *
 * Explicit options are intended for tests. Normal startup uses MONGODB_URI and
 * MONGODB_DB_NAME from the environment.
 */
export async function connectDatabase(options = {}) {
  if (database) {
    return database;
  }

  if (connecting) {
    return connecting;
  }

  const { uri, dbName } = resolveMongoConfig(options);

  connecting = (async () => {
    const connection = mongoose.createConnection(uri, {
      dbName,
      maxPoolSize: 10,
      serverSelectionTimeoutMS: 10_000,
      bufferCommands: false,
    });

    connection.on('error', (error) => {
      // Log only safe fields. Never log the connection string.
      logger.error(
        { errorName: error.name, errorMessage: error.message },
        'MongoDB connection error',
      );
    });

    try {
      await connection.asPromise();
      const models = createModels(connection);
      await Promise.all(Object.values(models).map((model) => model.init()));

      database = Object.freeze({ connection, models, dbName: connection.name });
      return database;
    } catch (error) {
      await connection.close().catch(() => {});
      throw new DatabaseConnectionError('Could not connect to MongoDB.', { cause: error });
    } finally {
      connecting = null;
    }
  })();

  return connecting;
}

export function getDatabase() {
  if (!database || database.connection.readyState !== CONNECTED_STATE) {
    throw new DatabaseNotConnectedError();
  }

  return database;
}

export function isDatabaseConnected() {
  return Boolean(database && database.connection.readyState === CONNECTED_STATE);
}

export async function disconnectDatabase() {
  if (connecting) {
    try {
      await connecting;
    } catch {
      // A failed connection attempt is already cleaned up by connectDatabase().
    }
  }

  if (!database) {
    return;
  }

  const current = database;
  database = null;
  await current.connection.close();
}
