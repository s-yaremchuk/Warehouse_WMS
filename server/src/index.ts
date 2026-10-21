import express from 'express';
import cors from 'cors';
import { config, prisma } from './config/index.js';
import routes from './routes/index.js';
import { errorHandler } from './middlewares/error.middleware.js';

const app = express();

// Middlewares
app.use(cors({
  origin: '*', // Для MVP дозволяємо підключення клієнта
  credentials: true,
}));
app.use(express.json());

// Healthcheck
app.get('/health', (_req, res) => {
  res.json({
    status: 'ok',
    service: 'WMS Warehouse API',
    timestamp: new Date().toISOString(),
  });
});

// API Routes
app.use('/api', routes);

// Global Error Handler
app.use(errorHandler);

// Start Server
const server = app.listen(config.port, () => {
  console.log(`🚀 [WMS Server] запущено на http://localhost:${config.port}`);
  console.log(`📋 Healthcheck доступний на http://localhost:${config.port}/health`);
});

// Graceful Shutdown
process.on('SIGTERM', async () => {
  console.log('SIGTERM signal received: closing HTTP server and DB connections');
  server.close(async () => {
    await prisma.$disconnect();
    console.log('HTTP server closed, Prisma disconnected');
  });
});
