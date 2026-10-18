const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const path = require('path');
require('dotenv').config();

const routes = require('./routes');
const { notFoundHandler, errorHandler } = require('./middleware/errorHandler');
const securityMonitorMiddleware = require('./middleware/securityMonitor');

const securityConfig = require('./config/securityConfig');

const app = express();

// --- Security & core middleware ---
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(cors({ origin: process.env.CORS_ORIGIN || '*' }));
app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true }));
app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
app.use(securityMonitorMiddleware);

// Rate limiting - protects all API endpoints from abuse (centralized configuration)
const apiLimiter = rateLimit({
  windowMs: securityConfig.RATE_LIMIT.API_WINDOW_MS,
  max: securityConfig.RATE_LIMIT.API_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api', apiLimiter);

// Stricter limiter on auth endpoints to prevent brute force / credential stuffing
const authLimiter = rateLimit({
  windowMs: securityConfig.RATE_LIMIT.AUTH_WINDOW_MS,
  max: securityConfig.RATE_LIMIT.AUTH_MAX,
  standardHeaders: true,
  legacyHeaders: false,
  message: { success: false, message: 'Too many requests, please try again later.' },
});
app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter);

// Secure static file serving for uploaded/processed images & audio
const ALLOWED_STATIC_EXTENSIONS = new Set(['.jpg', '.jpeg', '.png', '.webp', '.mp3', '.wav', '.ogg', '.m4a']);
app.use('/uploads', (req, res, next) => {
  // Prevent MIME-sniffing attacks
  res.setHeader('X-Content-Type-Options', 'nosniff');
  // Sandbox CSP to prevent HTML/SVG/script execution under application origin
  res.setHeader('Content-Security-Policy', "default-src 'none'; style-src 'unsafe-inline'; sandbox");
  // Allow cross-origin media rendering so frontend (e.g. port 3000) can display craft images
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

  const reqExt = path.extname(req.path).toLowerCase();
  if (reqExt && !ALLOWED_STATIC_EXTENSIONS.has(reqExt)) {
    return res.status(403).json({ success: false, message: 'Access denied: unsupported file type' });
  }
  next();
}, express.static(path.resolve(process.cwd(), 'uploads'), {
  dotfiles: 'ignore',
  index: false,
}));

// --- API routes ---
app.use('/api', routes);

app.get('/', (req, res) => {
  res.json({ success: true, message: 'Vistar Kala API', docs: '/api/health' });
});

// --- Error handling (must be last) ---
app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
