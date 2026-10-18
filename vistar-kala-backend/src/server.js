require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');

const app = require('./app');
const { sequelize } = require('./models');
const { verifyToken } = require('./utils/jwt');
const { attachIO } = require('./services/notificationService');
const { attachIO: attachSecurityIO } = require('./services/securityMonitor');
const { autoCloseExpiredAuctions } = require('./controllers/auctionController');

const PORT = process.env.PORT || 4000;

const server = http.createServer(app);

const io = new Server(server, {
  cors: { origin: process.env.CORS_ORIGIN || '*' },
});

// Clients authenticate their socket with the same JWT used for the REST API
// (socket.handshake.auth.token) and are joined to a room keyed by their user
// id, so notifications can be pushed to them in real time.
// Authenticated administrators are also joined to 'admin:security' for real-time alerts.
io.on('connection', (socket) => {
  const token = socket.handshake.auth && socket.handshake.auth.token;
  if (token) {
    try {
      const payload = verifyToken(token);
      socket.join(`user:${payload.userId}`);
      if (payload.role === 'admin') {
        socket.join('admin:security');
      }
    } catch (err) {
      // invalid token - socket stays connected but joins no room
    }
  }

  socket.on('disconnect', () => {});
});

attachIO(io);
attachSecurityIO(io);

async function start() {
  await sequelize.authenticate();
  // Prototype-friendly schema sync. For a production deployment this would
  await sequelize.sync();
  try {
    const qi = sequelize.getQueryInterface();
    const tableDesc = await qi.describeTable('bids');
    if (!tableDesc.integrityHash) {
      await qi.addColumn('bids', 'integrityHash', {
        type: require('sequelize').DataTypes.STRING(64),
        allowNull: true,
      });
    }
  } catch (_e) {}
  // eslint-disable-next-line no-console
  console.log(`Database connected (${sequelize.getDialect()}) and synced.`);

  server.listen(PORT, () => {
    // eslint-disable-next-line no-console
    console.log(`Vistar Kala backend listening on port ${PORT}`);
  });

  // Background job: auto-close auctions whose endTime has passed, and
  // activate auctions whose startTime has arrived. Runs every 30s.
  setInterval(() => {
    autoCloseExpiredAuctions().catch((err) => {
      // eslint-disable-next-line no-console
      console.error('Auto-close auctions job failed:', err);
    });
  }, 30 * 1000);
}

start().catch((err) => {
  // eslint-disable-next-line no-console
  console.error('Failed to start server:', err);
  process.exit(1);
});

module.exports = server;
