const http = require('http');
const { Server } = require('socket.io');
const env = require('./config/env');
const { connectDB, disconnectDB } = require('./config/db');
const { startChangeStreams } = require('./services/changeStreamService');
const app = require('./app');

const server = http.createServer(app);

const io = new Server(server, {
  cors: {
    origin: env.clientUrl.split(',').map((o) => o.trim()),
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'],
    credentials: true,
  },
});

app.set('io', io);

io.on('connection', (socket) => {
  socket.on('join:user', (userId) => {
    if (userId) {
      socket.join(`user:${userId}`);
    }
  });

  socket.on('join:role', (role) => {
    if (role) {
      socket.join(`role:${role}`);
    }
  });
});

const startServer = async () => {
  try {
    await connectDB();
    startChangeStreams(io);

    server.listen(env.port, () => {
      console.log(`[MediConnect AI] Server running in ${env.nodeEnv} mode on port ${env.port}`);
    });
  } catch (error) {
    console.error('[MediConnect AI] Startup failed:', error.message);
    process.exit(1);
  }
};

const shutdown = async (signal) => {
  console.log(`\n[MediConnect AI] Received ${signal}. Shutting down gracefully...`);
  server.close(async () => {
    await disconnectDB();
    process.exit(0);
  });

  setTimeout(() => {
    console.error('[MediConnect AI] Forcefully shutting down after timeout.');
    process.exit(1);
  }, 10000);
};

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));

startServer();
