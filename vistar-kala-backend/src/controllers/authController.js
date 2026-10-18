const bcrypt = require('bcryptjs');
const { User, ArtisanProfile, BuyerProfile } = require('../models');
const { signToken, revokeToken } = require('../utils/jwt');
const { generateOtp, verifyOtp: verifyOtpStore } = require('../utils/otpStore');
const { recordEvent } = require('../services/securityMonitor');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

// Helper to mask phone numbers in audit logs
function maskPhone(phone) {
  if (!phone || typeof phone !== 'string') return 'unknown';
  if (phone.length <= 4) return '****';
  return phone.slice(0, 3) + '****' + phone.slice(-2);
}

// POST /auth/send-otp
const sendOtp = asyncHandler(async (req, res) => {
  const { phone } = req.body;
  if (!phone || typeof phone !== 'string' || phone.trim().length < 8) {
    throw new ApiError(400, 'Valid phone number is required');
  }

  const result = generateOtp(phone.trim());
  if (result.error) {
    throw new ApiError(429, result.message);
  }

  res.json({
    success: true,
    message: 'OTP dispatched successfully via secure SMS gateway',
  });
});

// POST /auth/verify-otp
const verifyOtp = asyncHandler(async (req, res) => {
  const { phone, code } = req.body;
  if (!phone || !code) {
    throw new ApiError(400, 'phone and code are required');
  }

  const cleanPhone = phone.trim();
  const verification = verifyOtpStore(cleanPhone, code);

  if (!verification.valid) {
    recordEvent({
      eventType: 'FAILED_LOGIN',
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      route: req.originalUrl || req.url,
      method: req.method,
      metadata: { targetPhone: maskPhone(cleanPhone), reason: verification.reason },
    });
    throw new ApiError(400, verification.reason || 'Invalid OTP');
  }

  // Update phone verification status if user account already exists
  const user = await User.findOne({ where: { phone: cleanPhone } });
  if (user) {
    user.isPhoneVerified = true;
    await user.save();
  }

  res.json({
    success: true,
    message: 'Phone number verified successfully',
    verified: true,
  });
});

// POST /auth/logout
const logout = asyncHandler(async (req, res) => {
  const token = req.token;
  if (token) {
    revokeToken(token);
  }

  res.json({
    success: true,
    message: 'Logged out successfully; session token invalidated',
  });
});

// POST /auth/register
const register = asyncHandler(async (req, res) => {
  const { phone, password, name, role, otp } = req.body;
  if (!phone || !password) {
    throw new ApiError(400, 'phone and password are required');
  }

  if (typeof password !== 'string' || password.length < 8) {
    throw new ApiError(400, 'password must be at least 8 characters long');
  }

  const cleanPhone = phone.trim();
  const existing = await User.findOne({ where: { phone: cleanPhone } });
  if (existing) {
    throw new ApiError(409, 'Phone number is already registered');
  }

  // Optional OTP verification upon registration if provided
  let isPhoneVerified = false;
  if (otp) {
    const otpRes = verifyOtpStore(cleanPhone, otp);
    if (!otpRes.valid) {
      throw new ApiError(400, `Registration OTP verification failed: ${otpRes.reason}`);
    }
    isPhoneVerified = true;
  }

  // Security: Do not allow public creation of admin account
  const sanitizedRole = role === 'artisan' ? 'artisan' : 'buyer';

  const passwordHash = await bcrypt.hash(password, 12);

  const user = await User.create({
    phone: cleanPhone,
    passwordHash,
    name: name || null,
    role: sanitizedRole,
    isPhoneVerified,
  });

  if (user.role === 'artisan') {
    await ArtisanProfile.create({ userId: user.id });
  } else {
    await BuyerProfile.create({ userId: user.id });
  }

  const token = signToken({ userId: user.id, role: user.role });

  res.status(201).json({
    success: true,
    token,
    user: {
      id: user.id,
      phone: user.phone,
      name: user.name,
      role: user.role,
      languagePreference: user.languagePreference,
      isPhoneVerified: user.isPhoneVerified,
    },
  });
});

// POST /auth/login
const login = asyncHandler(async (req, res) => {
  const { phone, password } = req.body;
  if (!phone || !password) {
    throw new ApiError(400, 'phone and password are required');
  }

  const cleanPhone = phone.trim();
  const maskedPhone = maskPhone(cleanPhone);

  const user = await User.findOne({ where: { phone: cleanPhone } });
  if (!user || !user.passwordHash) {
    recordEvent({
      eventType: 'FAILED_LOGIN',
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      route: req.originalUrl || req.url,
      method: req.method,
      metadata: { targetPhone: maskedPhone, reason: 'USER_NOT_FOUND' },
    });
    throw new ApiError(401, 'Invalid phone number or password');
  }

  const isMatch = await bcrypt.compare(password, user.passwordHash);
  if (!isMatch) {
    recordEvent({
      eventType: 'FAILED_LOGIN',
      ipAddress: req.ip || req.connection?.remoteAddress,
      userAgent: req.headers['user-agent'],
      userId: user.id,
      route: req.originalUrl || req.url,
      method: req.method,
      metadata: { targetPhone: maskedPhone, reason: 'INCORRECT_PASSWORD' },
    });
    throw new ApiError(401, 'Invalid phone number or password');
  }

  const token = signToken({ userId: user.id, role: user.role });

  res.json({
    success: true,
    token,
    user: {
      id: user.id,
      phone: user.phone,
      name: user.name,
      role: user.role,
      languagePreference: user.languagePreference,
      isPhoneVerified: user.isPhoneVerified,
    },
  });
});

// GET /user/profile
const getProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  let profile = null;
  if (user.role === 'artisan') {
    profile = await ArtisanProfile.findOne({ where: { userId: user.id } });
  } else if (user.role === 'buyer') {
    profile = await BuyerProfile.findOne({ where: { userId: user.id } });
  }

  res.json({
    success: true,
    user: {
      id: user.id,
      phone: user.phone,
      name: user.name,
      role: user.role,
      languagePreference: user.languagePreference,
      isPhoneVerified: user.isPhoneVerified,
    },
    profile,
  });
});

// PUT /user/profile
const updateProfile = asyncHandler(async (req, res) => {
  const user = req.user;
  const { name, languagePreference, artisan, buyer } = req.body;

  if (name !== undefined) user.name = name;
  if (languagePreference !== undefined) user.languagePreference = languagePreference;
  await user.save();

  let profile = null;
  if (user.role === 'artisan' && artisan) {
    profile = await ArtisanProfile.findOne({ where: { userId: user.id } });
    if (!profile) profile = await ArtisanProfile.create({ userId: user.id });
    const { location, craftCategory, experienceYears, certificationsSummary } = artisan;
    if (location !== undefined) profile.location = location;
    if (craftCategory !== undefined) profile.craftCategory = craftCategory;
    if (experienceYears !== undefined) profile.experienceYears = experienceYears;
    if (certificationsSummary !== undefined) profile.certificationsSummary = certificationsSummary;
    await profile.save();
  } else if (user.role === 'buyer' && buyer) {
    profile = await BuyerProfile.findOne({ where: { userId: user.id } });
    if (!profile) profile = await BuyerProfile.create({ userId: user.id });
    const { companyName, buyerType, location } = buyer;
    if (companyName !== undefined) profile.companyName = companyName;
    if (buyerType !== undefined) profile.buyerType = buyerType;
    if (location !== undefined) profile.location = location;
    await profile.save();
  }

  res.json({
    success: true,
    user: {
      id: user.id,
      phone: user.phone,
      name: user.name,
      role: user.role,
      languagePreference: user.languagePreference,
    },
    profile,
  });
});

module.exports = {
  register,
  login,
  getProfile,
  updateProfile,
  sendOtp,
  verifyOtp,
  logout,
};
