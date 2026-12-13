const path = require('path');
const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const mongoose = require('mongoose');
const env = require('./config/env');

const app = express();

// Security headers
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
}));

// CORS configuration
const allowedOrigins = env.clientUrl.split(',').map((origin) => origin.trim());
app.use(cors({
  origin: (origin, callback) => {
    if (!origin || allowedOrigins.includes(origin)) {
      return callback(null, true);
    }
    return callback(new Error('Not allowed by CORS policy'));
  },
  credentials: true,
}));

// Global API rate limiter
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 300,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api', apiLimiter);

// Body parsers
app.use(express.json({ limit: '5mb' }));
app.use(express.urlencoded({ extended: true, limit: '5mb' }));

// Safe HTTP logging (never logs bodies, tokens, or sensitive headers)
app.use(morgan(env.isProduction ? 'combined' : 'dev'));

// Static folder for uploaded files (guarded endpoints will serve sensitive reports)
app.use('/uploads/public', express.static(path.join(__dirname, 'uploads/public')));

// Health check endpoint (includes live MongoDB Atlas connection state)
app.get('/api/health', (req, res) => {
  const readyStates = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };
  const dbState = readyStates[mongoose.connection.readyState] || 'unknown';

  res.status(mongoose.connection.readyState === 1 ? 200 : 503).json({
    success: mongoose.connection.readyState === 1,
    service: 'MediConnect AI API',
    environment: env.nodeEnv,
    database: {
      provider: 'MongoDB Atlas',
      status: dbState,
      name: mongoose.connection.name || null,
    },
    timestamp: new Date().toISOString(),
  });
});

// Mount all REST API modules
app.use('/api', require('./routes'));

// Root route
app.get('/', (req, res) => {
  res.json({
    success: true,
    name: 'MediConnect AI API',
    tagline: 'One Platform. Complete Healthcare. Smarter Medical Assistance.',
    docs: '/api/health',
  });
});

// 404 handler
app.use((req, res) => {
  res.status(404).json({
    success: false,
    message: `Route not found: ${req.method} ${req.originalUrl}`,
  });
});

// Global error handler
app.use((err, req, res, next) => {
  const statusCode = err.statusCode || 500;
  if (!env.isProduction) {
    console.error(`[Error] ${statusCode} - ${err.message}`);
  }
  res.status(statusCode).json({
    success: false,
    message: err.message || 'Internal Server Error',
  });
});

module.exports = app;
