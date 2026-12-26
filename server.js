'use strict';

const config = require('./config');
const app = require('./app');
const { connectDB, closeDB } = require('./config/database');

let server;

async function start() {
  try {
    await connectDB();

    server = app.listen(config.port, () => {
      console.log('');
      console.log('╔══════════════════════════════════════════════════════╗');
      console.log('║                ClinEx OSCE — Phase 2                 ║');
      console.log('╚══════════════════════════════════════════════════════╝');
      console.log(`  Environment : ${config.env}`);
      console.log(`  URL         : http://localhost:${config.port}`);
      console.log(`  Health      : http://localhost:${config.port}/api/health`);
      console.log('');
    });

    const gracefulShutdown = async (signal) => {
      console.log(
        `\n[ClinEx OSCE] ${signal} received. Shutting down gracefully...`
      );

      if (server) {
        server.close(async () => {
          await closeDB();
          console.log('[ClinEx OSCE] Shutdown complete.');
          process.exit(0);
        });
      } else {
        await closeDB();
        process.exit(0);
      }

      // Force exit if shutdown hangs
      setTimeout(() => process.exit(1), 10000).unref();
    };

    process.on('SIGINT', () => gracefulShutdown('SIGINT'));
    process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  } catch (error) {
    console.error(`[ClinEx OSCE] Failed to start: ${error.message}`);
    process.exit(1);
  }
}

start();
