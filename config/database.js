'use strict';

const mongoose = require('mongoose');
const config = require('./index');

let isConnected = false;
let listenersAttached = false;
let retryCount = 0;
let retryTimer = null;

const CONNECTION_OPTIONS = {
  maxPoolSize: config.mongo.maxPoolSize,
  minPoolSize: config.mongo.minPoolSize,
  serverSelectionTimeoutMS: config.mongo.serverSelectionTimeoutMS,
  socketTimeoutMS: config.mongo.socketTimeoutMS,
  heartbeatFrequencyMS: config.mongo.heartbeatFrequencyMS,
  retryWrites: true,
  retryReads: true,
  family: 4,
  dbName: config.mongo.dbName,
};

function attachEventListeners() {
  const connection = mongoose.connection;

  connection.on('connected', () => {
    isConnected = true;
    retryCount = 0;
    console.log(
      `[MongoDB] Connected to ${connection.host}:${connection.port}/${connection.name}`
    );
  });

  connection.on('disconnected', () => {
    isConnected = false;
    console.warn('[MongoDB] Disconnected. Mongoose will attempt to reconnect.');
  });

  connection.on('reconnected', () => {
    isConnected = true;
    console.log('[MongoDB] Reconnected successfully.');
  });

  connection.on('error', (err) => {
    isConnected = false;
    console.error(`[MongoDB] Connection error: ${err.message}`);
  });
}

async function connectDB() {
  if (isConnected) {
    return mongoose.connection;
  }

  if (!config.mongo.uri) {
    throw new Error(
      'MONGODB_URI is not defined. Add it to your .env file before starting the server.'
    );
  }

  // Attach listeners BEFORE connecting — the 'connected' event fires
  // during mongoose.connect(), so they must be registered first.
  if (!listenersAttached) {
    attachEventListeners();
    listenersAttached = true;
  }

  try {
    await mongoose.connect(config.mongo.uri, CONNECTION_OPTIONS);
    isConnected = true; // belt-and-suspenders; the event listener also sets this
    return mongoose.connection;
  } catch (error) {
    retryCount += 1;

    if (retryCount > config.mongo.maxRetries) {
      throw new Error(
        `MongoDB connection failed after ${config.mongo.maxRetries} retries: ${error.message}`
      );
    }

    const delay = config.mongo.retryDelayMs * retryCount;
    console.warn(
      `[MongoDB] Connection attempt ${retryCount} failed. Retrying in ${delay}ms...`
    );

    await new Promise((resolve) => {
      retryTimer = setTimeout(resolve, delay);
    });

    return connectDB();
  }
}

async function closeDB() {
  if (retryTimer) {
    clearTimeout(retryTimer);
    retryTimer = null;
  }

  if (mongoose.connection.readyState !== 0) {
    await mongoose.connection.close();
    console.log('[MongoDB] Connection closed.');
  }
}

function getDBStatus() {
  const state = mongoose.connection.readyState;
  const states = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  return {
    readyState: state,
    status: states[state] || 'unknown',
    host: mongoose.connection.host || null,
    database: mongoose.connection.name || null,
  };
}

module.exports = {
  connectDB,
  closeDB,
  getDBStatus,
};
