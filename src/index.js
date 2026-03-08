const http = require('http');
const app = require('./app');
const config = require('./config');
const connectDB = require('./db');
const { initSocket } = require('./socket');

async function main() {
  await connectDB();

  const server = http.createServer(app);
  initSocket(server);

  server.listen(config.port, () => {
    console.log(`FinChat server listening on port ${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
