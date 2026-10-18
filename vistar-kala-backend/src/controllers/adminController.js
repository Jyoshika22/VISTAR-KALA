const {
  User,
  ArtisanProfile,
  Certification,
  Product,
  Auction,
  Requirement,
  Order,
  MarketPrice,
  SecurityEvent,
} = require('../models');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const { notify } = require('../services/notificationService');
const {
  getSecuritySummaryStats,
  getActorRiskProfile,
  getSecurityDashboardData,
  clearTemporaryMitigation,
  getActiveMitigations,
  verifyLogIntegrity,
} = require('../services/securityMonitor');
const { UUID_REGEX } = require('../middleware/validateUuid');
const { Op } = require('sequelize');

// --- Artisan verification ---

// GET /admin/artisans?status=PENDING
const listArtisans = asyncHandler(async (req, res) => {
  const where = {};
  if (req.query.status) where.verificationStatus = req.query.status;
  const artisans = await ArtisanProfile.findAll({
    where,
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'phone'] }],
  });
  res.json({ success: true, artisans });
});

// PUT /admin/artisans/:id/verify  { status: 'VERIFIED' | 'NOT_VERIFIED' | 'PENDING' | 'NOT_APPLICABLE' }
const verifyArtisan = asyncHandler(async (req, res) => {
  const profile = await ArtisanProfile.findByPk(req.params.id);
  if (!profile) throw new ApiError(404, 'Artisan profile not found');

  const { status } = req.body;
  const valid = ['VERIFIED', 'PENDING', 'NOT_VERIFIED', 'NOT_APPLICABLE'];
  if (!valid.includes(status)) throw new ApiError(400, `status must be one of: ${valid.join(', ')}`);

  profile.verificationStatus = status;
  await profile.save();

  await notify(profile.userId, 'VERIFICATION_UPDATE', `Your artisan verification status is now: ${status}.`, {
    type: 'ArtisanProfile',
    id: profile.id,
  });

  res.json({ success: true, profile });
});

// --- Certification review ---

// GET /admin/certifications?status=PENDING
const listCertifications = asyncHandler(async (req, res) => {
  const where = {};
  if (req.query.status) where.verificationStatus = req.query.status;
  const certifications = await Certification.findAll({ where });
  res.json({ success: true, certifications });
});

// PUT /admin/certifications/:id/review
const reviewCertification = asyncHandler(async (req, res) => {
  const cert = await Certification.findByPk(req.params.id);
  if (!cert) throw new ApiError(404, 'Certification not found');

  const { status, verificationSource } = req.body;
  const valid = ['VERIFIED', 'PENDING', 'NOT_VERIFIED', 'NOT_APPLICABLE'];
  if (!valid.includes(status)) throw new ApiError(400, `status must be one of: ${valid.join(', ')}`);

  cert.verificationStatus = status;
  cert.verificationDate = new Date();
  if (verificationSource) cert.verificationSource = verificationSource;
  await cert.save();

  res.json({ success: true, certification: cert });
});

// --- Reported products ---

// GET /admin/products/reported
const listReportedProducts = asyncHandler(async (req, res) => {
  const products = await Product.findAll({ where: { isReported: true } });
  res.json({ success: true, products });
});

// PUT /admin/products/:id/resolve-report  { action: 'unpublish' | 'dismiss' }
const resolveProductReport = asyncHandler(async (req, res) => {
  const product = await Product.findByPk(req.params.id);
  if (!product) throw new ApiError(404, 'Product not found');

  const { action } = req.body;
  if (action === 'unpublish') {
    product.status = 'UNPUBLISHED';
  }
  product.isReported = false;
  await product.save();

  res.json({ success: true, product });
});

// --- Monitoring ---

// GET /admin/auctions
const monitorAuctions = asyncHandler(async (req, res) => {
  const auctions = await Auction.findAll({ include: [{ model: Product, as: 'product' }], order: [['createdAt', 'DESC']] });
  res.json({ success: true, auctions });
});

// GET /admin/requirements
const monitorRequirements = asyncHandler(async (req, res) => {
  const requirements = await Requirement.findAll({ order: [['createdAt', 'DESC']] });
  res.json({ success: true, requirements });
});

// --- User management ---

// GET /admin/users
const listUsers = asyncHandler(async (req, res) => {
  const where = {};
  if (req.query.role) where.role = req.query.role;
  const users = await User.findAll({
    where,
    attributes: ['id', 'phone', 'name', 'role', 'languagePreference', 'isPhoneVerified', 'createdAt'],
  });
  res.json({ success: true, users });
});

// PUT /admin/users/:id/role  { role: 'artisan' | 'buyer' | 'admin' }
const updateUserRole = asyncHandler(async (req, res) => {
  const user = await User.findByPk(req.params.id);
  if (!user) throw new ApiError(404, 'User not found');

  const { role } = req.body;
  if (!['artisan', 'buyer', 'admin'].includes(role)) throw new ApiError(400, 'Invalid role');

  user.role = role;
  await user.save();

  if (role === 'artisan') {
    const existing = await ArtisanProfile.findOne({ where: { userId: user.id } });
    if (!existing) await ArtisanProfile.create({ userId: user.id });
  }

  res.json({ success: true, user });
});

// --- Dispute resolution (orders) ---

// PUT /admin/disputes/:orderId/resolve  { resolutionNote, status }
const resolveDispute = asyncHandler(async (req, res) => {
  const order = await Order.findByPk(req.params.orderId);
  if (!order) throw new ApiError(404, 'Order not found');

  const { status, resolutionNote } = req.body;
  if (status) order.status = status;
  if (resolutionNote) order.deliveryInfo = `${order.deliveryInfo ? order.deliveryInfo + ' | ' : ''}Dispute resolution: ${resolutionNote}`;
  await order.save();

  await notify(order.buyerId, 'DISPUTE_RESOLVED', 'An admin has resolved the dispute on your order.', { type: 'Order', id: order.id });
  await notify(order.artisanId, 'DISPUTE_RESOLVED', 'An admin has resolved a dispute on an order.', { type: 'Order', id: order.id });

  res.json({ success: true, order });
});

// --- Market price data management ---

// GET /admin/market-prices
const listMarketPrices = asyncHandler(async (req, res) => {
  const where = {};
  ['category', 'material', 'region'].forEach((f) => {
    if (req.query[f]) where[f] = req.query[f];
  });
  const marketPrices = await MarketPrice.findAll({ where, order: [['dateCollected', 'DESC']] });
  res.json({ success: true, marketPrices });
});

// POST /admin/market-prices
const createMarketPrice = asyncHandler(async (req, res) => {
  const { category, material, region, comparableSellingPrice, source, demandIndicator, dateCollected } = req.body;
  if (!category || comparableSellingPrice === undefined) {
    throw new ApiError(400, 'category and comparableSellingPrice are required');
  }
  const marketPrice = await MarketPrice.create({
    category,
    material,
    region,
    comparableSellingPrice,
    source,
    demandIndicator,
    dateCollected: dateCollected || new Date(),
  });
  res.status(201).json({ success: true, marketPrice });
});

// PUT /admin/market-prices/:id
const updateMarketPrice = asyncHandler(async (req, res) => {
  const marketPrice = await MarketPrice.findByPk(req.params.id);
  if (!marketPrice) throw new ApiError(404, 'Market price entry not found');

  ['category', 'material', 'region', 'comparableSellingPrice', 'source', 'demandIndicator', 'dateCollected'].forEach((f) => {
    if (req.body[f] !== undefined) marketPrice[f] = req.body[f];
  });
  await marketPrice.save();
  res.json({ success: true, marketPrice });
});

// DELETE /admin/market-prices/:id
const deleteMarketPrice = asyncHandler(async (req, res) => {
  const marketPrice = await MarketPrice.findByPk(req.params.id);
  if (!marketPrice) throw new ApiError(404, 'Market price entry not found');
  await marketPrice.destroy();
  res.json({ success: true, message: 'Market price entry deleted' });
});

// --- Security & SAM monitoring ---

// --- Security & SAM monitoring (Phases 2 & 3) ---

// GET /admin/security-events
const listSecurityEvents = asyncHandler(async (req, res) => {
  const { eventType, severity, ipAddress, userId, route, method, startDate, endDate, page = 1, limit = 50 } = req.query;

  const where = {};
  if (eventType) where.eventType = eventType;
  if (severity) where.severity = severity;
  if (ipAddress) where.ipAddress = ipAddress;
  if (method) where.method = method.toUpperCase();

  if (userId) {
    if (!UUID_REGEX.test(userId)) {
      throw new ApiError(400, 'Invalid userId format: must be a valid UUID');
    }
    where.userId = userId;
  }

  if (route) {
    where.route = { [Op.like]: `%${route}%` };
  }

  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) {
      const parsedStart = new Date(startDate);
      if (isNaN(parsedStart.getTime())) throw new ApiError(400, 'Invalid startDate format');
      where.createdAt[Op.gte] = parsedStart;
    }
    if (endDate) {
      const parsedEnd = new Date(endDate);
      if (isNaN(parsedEnd.getTime())) throw new ApiError(400, 'Invalid endDate format');
      where.createdAt[Op.lte] = parsedEnd;
    }
  }

  const rawPage = parseInt(page, 10);
  const rawLimit = parseInt(limit, 10);
  if (isNaN(rawPage) || rawPage < 1) {
    throw new ApiError(400, 'page must be an integer greater than or equal to 1');
  }
  if (isNaN(rawLimit) || rawLimit < 1 || rawLimit > 100) {
    throw new ApiError(400, 'limit must be an integer between 1 and 100');
  }

  const { rows, count } = await SecurityEvent.findAndCountAll({
    where,
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'phone', 'role'] }],
    limit: rawLimit,
    offset: (rawPage - 1) * rawLimit,
    order: [['createdAt', 'DESC']],
  });

  res.json({
    success: true,
    events: rows,
    pagination: {
      page: rawPage,
      limit: rawLimit,
      total: count,
      totalPages: Math.ceil(count / rawLimit),
    },
  });
});

// GET /admin/security-summary
const getSecuritySummary = asyncHandler(async (req, res) => {
  const totalEvents = await SecurityEvent.count();

  const [lowCount, mediumCount, highCount, criticalCount] = await Promise.all([
    SecurityEvent.count({ where: { severity: 'LOW' } }),
    SecurityEvent.count({ where: { severity: 'MEDIUM' } }),
    SecurityEvent.count({ where: { severity: 'HIGH' } }),
    SecurityEvent.count({ where: { severity: 'CRITICAL' } }),
  ]);

  const recentAlerts = await SecurityEvent.findAll({
    where: {
      severity: ['HIGH', 'CRITICAL'],
    },
    limit: 10,
    order: [['createdAt', 'DESC']],
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'phone', 'role'] }],
  });

  const inMemoryStats = getSecuritySummaryStats();

  res.json({
    success: true,
    summary: {
      totalLoggedEvents: totalEvents,
      bySeverity: {
        LOW: lowCount,
        MEDIUM: mediumCount,
        HIGH: highCount,
        CRITICAL: criticalCount,
      },
      recentHighCriticalAlerts: recentAlerts,
      slidingWindow: inMemoryStats,
    },
  });
});

// GET /admin/security-dashboard (Phase 3 Core Dashboard)
const getSecurityDashboard = asyncHandler(async (req, res) => {
  const dashboardData = await getSecurityDashboardData();
  res.json({
    success: true,
    ...dashboardData,
  });
});

// GET /admin/security-actors/:actorKey (Phase 3 Actor Risk Profile)
const getActorProfile = asyncHandler(async (req, res) => {
  const { actorKey } = req.params;
  if (!actorKey) throw new ApiError(400, 'actorKey is required');

  const profile = getActorRiskProfile(actorKey);
  if (!profile) {
    return res.json({
      success: true,
      actor: {
        actorKey,
        riskScore: 0,
        severity: 'LOW',
        activeEventsCount: 0,
        message: 'No suspicious events recorded in active sliding window.',
      },
    });
  }

  res.json({ success: true, actor: profile });
});

// POST /admin/security-mitigations/:actorKey/clear (Phase 3 Manual Mitigation Clear)
const clearActorMitigation = asyncHandler(async (req, res) => {
  const { actorKey } = req.params;
  if (!actorKey) throw new ApiError(400, 'actorKey is required');

  const cleared = await clearTemporaryMitigation(actorKey, req.user.phone || req.user.id || 'admin');
  if (!cleared) {
    return res.status(404).json({ success: false, message: 'No active temporary mitigation found for this actor' });
  }

  res.json({ success: true, message: `Temporary mitigation cleared for ${actorKey}` });
});

// GET /admin/security-events/verify-integrity (Phase 4 Cryptographic Tamper-Evidence Verification)
const verifyLogIntegrityHandler = asyncHandler(async (req, res) => {
  const result = await verifyLogIntegrity();
  res.json({
    success: true,
    ...result,
  });
});

// GET /admin/security-events/export?format=json|csv (Phase 4 Forensic & SIEM Export)
const exportSecurityEvents = asyncHandler(async (req, res) => {
  const { format = 'json', eventType, severity, startDate, endDate } = req.query;

  const where = {};
  if (eventType) where.eventType = eventType;
  if (severity) where.severity = severity;
  if (startDate || endDate) {
    where.createdAt = {};
    if (startDate) where.createdAt[Op.gte] = new Date(startDate);
    if (endDate) where.createdAt[Op.lte] = new Date(endDate);
  }

  const events = await SecurityEvent.findAll({
    where,
    order: [['createdAt', 'ASC']],
    limit: 1000,
    include: [{ model: User, as: 'user', attributes: ['id', 'name', 'phone', 'role'] }],
  });

  const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

  if (String(format).toLowerCase() === 'csv') {
    const headers = [
      'id',
      'createdAt',
      'eventType',
      'severity',
      'riskScore',
      'actorType',
      'actorId',
      'ipAddress',
      'route',
      'method',
      'recordHash',
      'previousHash',
    ];

    const escapeCsv = (val) => {
      if (val === null || val === undefined) return '';
      const str = String(val).replace(/"/g, '""');
      return `"${str}"`;
    };

    const rows = events.map((e) => {
      const actorType = e.userId ? 'USER' : 'IP';
      const actorId = e.userId || e.ipAddress || 'UNKNOWN';
      return [
        escapeCsv(e.id),
        escapeCsv(e.createdAt?.toISOString ? e.createdAt.toISOString() : e.createdAt),
        escapeCsv(e.eventType),
        escapeCsv(e.severity),
        escapeCsv(e.riskScore),
        escapeCsv(actorType),
        escapeCsv(actorId),
        escapeCsv(e.ipAddress),
        escapeCsv(e.route),
        escapeCsv(e.method),
        escapeCsv(e.recordHash),
        escapeCsv(e.previousHash),
      ].join(',');
    });

    const csvContent = [headers.join(','), ...rows].join('\r\n');

    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="vistar-kala-security-audit-${timestamp}.csv"`);
    return res.send(csvContent);
  }

  // Default: JSON export
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Content-Disposition', `attachment; filename="vistar-kala-security-audit-${timestamp}.json"`);
  return res.json({
    success: true,
    exportedAt: new Date().toISOString(),
    totalExported: events.length,
    events,
  });
});

module.exports = {
  listArtisans,
  verifyArtisan,
  listCertifications,
  reviewCertification,
  listReportedProducts,
  resolveProductReport,
  monitorAuctions,
  monitorRequirements,
  listUsers,
  updateUserRole,
  resolveDispute,
  listMarketPrices,
  createMarketPrice,
  updateMarketPrice,
  deleteMarketPrice,
  listSecurityEvents,
  getSecuritySummary,
  getSecurityDashboard,
  getActorProfile,
  clearActorMitigation,
  verifyLogIntegrityHandler,
  exportSecurityEvents,
};

