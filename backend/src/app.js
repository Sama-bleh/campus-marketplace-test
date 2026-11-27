// Builds the Express app.
//
// ONE codebase, THREE deployments:
//   - On your laptop (server.js) all three services run together on port 3000.
//   - On AWS each service is its OWN Lambda function (lambda.js reads SERVICE_NAME):
//       campus-accounts-api  -> /api/auth, /api/users, /api/admin     (Service A)
//       campus-listings-api  -> /api/listings, /api/uploads           (Service B)
//       campus-requests-api  -> /api/requests, /api/reports           (Service C)
//   API Gateway sends each route to the right function.
// Why? Each student owns, deploys, monitors and secures their own function
// (own IAM role, own CloudWatch log group), but the code, the database and the
// JWT middleware stay shared, so the services still work as ONE application.
const express = require('express');
const cors = require('cors');
const { securityHeaders, requestLogger, notFoundHandler, errorHandler } = require('./middleware/common');
const { getSql } = require('./db');

const ALL_SERVICES = ['accounts', 'listings', 'requests'];

function corsOptions() {
  const allowed = (process.env.CORS_ORIGINS || 'http://localhost:5173')
    .split(',').map((origin) => origin.trim()).filter(Boolean);
  return {
    origin(origin, callback) {
      // No Origin header = not a browser (curl, Postman): CORS does not apply to them.
      callback(null, !origin || allowed.includes(origin));
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Authorization', 'X-Turnstile-Token'],
    maxAge: 600, // the browser may cache the preflight answer for 10 minutes
  };
}

function createApp({ services = ALL_SERVICES } = {}) {
  const app = express();
  app.disable('x-powered-by'); // do not advertise "Express" to attackers

  app.use(securityHeaders);
  app.use(cors(corsOptions()));
  app.use(express.json({ limit: '100kb' })); // bigger bodies -> 413
  app.use(requestLogger);

  const runtime = process.env.AWS_LAMBDA_FUNCTION_NAME ? 'lambda' : 'pc';

  app.get('/', (req, res) => {
    res.status(200).json({ name: 'Campus Marketplace API', services, health: '/api/health' });
  });

  // Health check WITHOUT the database (Lab 5/7): proves the deployment itself works.
  app.get('/api/health', (req, res) => {
    res.status(200).json({
      status: 'ok', services, runtime,
      function: process.env.AWS_LAMBDA_FUNCTION_NAME, environment: process.env.NODE_ENV || 'development',
    });
  });

  // Health check WITH the database: if /api/health works but this fails, the problem is DATABASE_URL.
  app.get('/api/health/db', async (req, res) => {
    const sql = getSql();
    const started = Date.now();
    await sql`SELECT 1`;
    res.status(200).json({ status: 'ok', database: 'reachable', ms: Date.now() - started });
  });

  if (services.includes('accounts')) {
    const routes = require('./routes/accounts');
    app.use('/api/auth', routes.auth);
    app.use('/api/users', routes.users);
    app.use('/api/admin', routes.admin);
  }
  if (services.includes('listings')) {
    const routes = require('./routes/listings');
    app.use('/api/listings', routes.listings);
    app.use('/api/uploads', routes.uploads);
  }
  if (services.includes('requests')) {
    const routes = require('./routes/requests');
    app.use('/api/requests', routes.requests);
    app.use('/api/reports', routes.reports);
  }

  app.use(notFoundHandler);
  app.use(errorHandler);
  return app;
}

module.exports = { createApp, ALL_SERVICES };
