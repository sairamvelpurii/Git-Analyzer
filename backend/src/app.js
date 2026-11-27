import cors from 'cors';
import express from 'express';
import helmet from 'helmet';
import morgan from 'morgan';
import { config } from './config/config.js';
import { errorHandler, notFoundHandler } from './middleware/errorHandler.js';
import { apiRateLimiter } from './middleware/rateLimiter.js';
import apiRoutes from './routes/index.js';
import { logger } from './utils/logger.js';

/**
 * Express Application Setup (`app.js`)
 *
 * Kept separate from `server.js` (which opens the TCP port) so automated
 * Supertest integration tests can mount `app` directly in memory.
 */
const app = express();

// Trust first proxy (Nginx in Docker Compose) for accurate rate-limit IP tracking
app.set('trust proxy', 1);

// 1. Security HTTP headers
app.use(helmet());

// 2. Restrict browser requests to the configured React frontend origin(s)
app.use(
  cors({
    origin: config.corsOrigins.length <= 1 ? config.corsOrigin : config.corsOrigins,
    credentials: true,
    methods: ['GET', 'POST', 'PATCH', 'PUT', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization'],
  }),
);

// 3. Structured request logging (skipped during test runs)
if (!config.isTest) {
  app.use(
    morgan('combined', {
      stream: {
        write: (line) => logger.info('http_request', { accessLog: line.trim() }),
      },
    }),
  );
}

// 4. Parse JSON bodies while preserving raw Buffer bytes on GitHub webhooks for HMAC-SHA256 verification
app.use(
  express.json({
    limit: '2mb',
    verify: (req, _res, buf) => {
      if (req.originalUrl && req.originalUrl.startsWith('/api/webhooks/github')) {
        req.rawBody = buf;
      }
    },
  }),
);

// 5. Apply baseline rate limiter and mount versioned REST routes
app.use('/api', apiRateLimiter, apiRoutes);

// 6. Catch unmatched routes and convert all errors into standard JSON envelopes
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
