/**
 * testCybersecurityControls.js
 * ----------------------------
 * VISTAR KALA - Comprehensive Cybersecurity Audit & Verification Test Suite.
 * 
 * Deterministically tests all 11 Cybersecurity Controls & SAM features:
 *  [Control 1] OTP Verification Lifecycle & Phone-Verification State
 *  [Control 2] JWT Secret Hardening, Expiration & Token Revocation (Logout)
 *  [Control 3] Cross-User IDOR Boundaries (Products & AI Image Enhancer)
 *  [Control 4] Reverse-Bid Access Authorization & Artisan PII Redaction
 *  [Control 5] Order State Transitions & Unauthorized Payment Tampering Prevention
 *  [Control 6] Secure Media Processing & Magic Bytes File Signature Enforcement
 *  [Control 7] Static Upload Serving Security Headers (nosniff, CSP sandbox, extension whitelist)
 *  [Control 8] Auction Bidder Privacy & Public Bidder Identity Masking
 *  [Control 9] Database TLS Strict Certificate Verification (rejectUnauthorized: true)
 *  [Control 10] Bid Integrity HMAC Generation & Tamper Detection
 *  [Control 11] SAM Authorization, Privacy-Conscious Redaction & Dashboard Intelligence
 * 
 * Usage:
 *   node src/scripts/testCybersecurityControls.js
 */

const http = require('http');
const path = require('path');
const fs = require('fs');
const { v4: uuidv4 } = require('uuid');
const app = require('../app');
const {
  sequelize,
  User,
  Product,
  ProductImage,
  Requirement,
  ReverseBid,
  Order,
  Auction,
  Bid,
  ArtisanProfile,
  BuyerProfile,
  SecurityEvent,
} = require('../models');
const { signToken, revokeToken, isTokenRevoked } = require('../utils/jwt');
const { generateOtp, verifyOtp, clearOtpForTesting } = require('../utils/otpStore');
const { clearBlacklistForTesting } = require('../utils/tokenBlacklist');
const { computeBidHmac, verifyBidIntegrity } = require('../utils/bidIntegrity');
const { resetSlidingWindowForTesting, getSecurityDashboardData } = require('../services/securityMonitor');
const { validateFileSignature } = require('../middleware/upload');

// ANSI Color formatting
const C = {
  reset: '\x1b[0m',
  bold: '\x1b[1m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  blue: '\x1b[34m',
  cyan: '\x1b[36m',
  white: '\x1b[37m',
};

function pass(msg) {
  console.log(`  ${C.green}✓ PASS:${C.reset} ${msg}`);
}
function fail(msg) {
  console.log(`  ${C.red}✗ FAIL:${C.reset} ${msg}`);
  throw new Error(`Test assertion failed: ${msg}`);
}
function info(msg) {
  console.log(`  ${C.cyan}ℹ INFO:${C.reset} ${msg}`);
}
function header(text) {
  console.log(`\n${C.bold}${C.cyan}======================================================================${C.reset}`);
  console.log(`${C.bold}${C.yellow}  ${text}${C.reset}`);
  console.log(`${C.bold}${C.cyan}======================================================================${C.reset}`);
}

function makeRequest(server, options, bodyData = null) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const headers = {
      'User-Agent': 'Cybersecurity-Audit-Runner/1.0',
      ...(options.headers || {}),
    };
    if (bodyData && !headers['Content-Type']) {
      headers['Content-Type'] = 'application/json';
    }

    const reqOptions = {
      hostname: '127.0.0.1',
      port: address.port,
      path: options.path,
      method: options.method || 'GET',
      headers,
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (chunk) => {
        data += chunk;
      });
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_e) {
          json = data;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data: json,
        });
      });
    });

    req.on('error', reject);
    if (bodyData) {
      req.write(typeof bodyData === 'string' ? bodyData : JSON.stringify(bodyData));
    }
    req.end();
  });
}

// Multipart form builder helper for file upload tests
function makeMultipartRequest(server, pathStr, token, fieldName, filename, fileBuffer, mimeType, extraFields = {}) {
  return new Promise((resolve, reject) => {
    const address = server.address();
    const boundary = `----WebKitFormBoundary${uuidv4().replace(/-/g, '')}`;

    let body = Buffer.alloc(0);
    function append(buf) {
      body = Buffer.concat([body, Buffer.isBuffer(buf) ? buf : Buffer.from(buf)]);
    }

    for (const [key, val] of Object.entries(extraFields)) {
      append(`--${boundary}\r\nContent-Disposition: form-data; name="${key}"\r\n\r\n${val}\r\n`);
    }

    append(`--${boundary}\r\nContent-Disposition: form-data; name="${fieldName}"; filename="${filename}"\r\nContent-Type: ${mimeType}\r\n\r\n`);
    append(fileBuffer);
    append(`\r\n--${boundary}--\r\n`);

    const reqOptions = {
      hostname: '127.0.0.1',
      port: address.port,
      path: pathStr,
      method: 'POST',
      headers: {
        'User-Agent': 'Cybersecurity-Audit-Runner/1.0',
        'Authorization': `Bearer ${token}`,
        'Content-Type': `multipart/form-data; boundary=${boundary}`,
        'Content-Length': body.length,
      },
    };

    const req = http.request(reqOptions, (res) => {
      let data = '';
      res.on('data', (c) => (data += c));
      res.on('end', () => {
        let json = null;
        try {
          json = JSON.parse(data);
        } catch (_e) {
          json = data;
        }
        resolve({
          statusCode: res.statusCode,
          headers: res.headers,
          data: json,
        });
      });
    });

    req.on('error', reject);
    req.write(body);
    req.end();
  });
}

async function runCybersecurityTests() {
  header('VISTAR KALA — CYBERSECURITY AUDIT & VERIFICATION SUITE');

  await sequelize.authenticate();
  await sequelize.sync();
  resetSlidingWindowForTesting();
  clearOtpForTesting();
  clearBlacklistForTesting();
  const testStartTime = new Date(Date.now() - 1000);

  const server = http.createServer(app);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const serverPort = server.address().port;
  info(`Test HTTP server listening on port ${serverPort}`);

  try {
    // ─── SETUP USERS ──────────────────────────────────────────────────────────
    info('Setting up isolated test identities...');
    const testAdmin = await User.create({
      phone: `999000${Math.floor(1000 + Math.random() * 9000)}`,
      passwordHash: 'dummy_hash',
      name: 'Security Admin',
      role: 'admin',
      isPhoneVerified: true,
    });
    const testArtisanA = await User.create({
      phone: `999111${Math.floor(1000 + Math.random() * 9000)}`,
      passwordHash: 'dummy_hash',
      name: 'Artisan Master A',
      role: 'artisan',
      isPhoneVerified: true,
    });
    const testArtisanB = await User.create({
      phone: `999222${Math.floor(1000 + Math.random() * 9000)}`,
      passwordHash: 'dummy_hash',
      name: 'Artisan Master B',
      role: 'artisan',
      isPhoneVerified: true,
    });
    const testBuyer1 = await User.create({
      phone: `999333${Math.floor(1000 + Math.random() * 9000)}`,
      passwordHash: 'dummy_hash',
      name: 'Verified Buyer One',
      role: 'buyer',
      isPhoneVerified: true,
    });
    const testBuyer2 = await User.create({
      phone: `999444${Math.floor(1000 + Math.random() * 9000)}`,
      passwordHash: 'dummy_hash',
      name: 'Verified Buyer Two',
      role: 'buyer',
      isPhoneVerified: true,
    });

    await ArtisanProfile.create({ userId: testArtisanA.id, location: 'Jaipur', craftCategory: 'Pottery' });
    await ArtisanProfile.create({ userId: testArtisanB.id, location: 'Pochampally', craftCategory: 'Ikat' });
    await BuyerProfile.create({ userId: testBuyer1.id, companyName: 'Heritage Retail' });
    await BuyerProfile.create({ userId: testBuyer2.id, companyName: 'Global Crafts Inc' });

    const adminToken = signToken({ userId: testAdmin.id, role: testAdmin.role });
    const artisanTokenA = signToken({ userId: testArtisanA.id, role: testArtisanA.role });
    const artisanTokenB = signToken({ userId: testArtisanB.id, role: testArtisanB.role });
    const buyerToken1 = signToken({ userId: testBuyer1.id, role: testBuyer1.role });
    const buyerToken2 = signToken({ userId: testBuyer2.id, role: testBuyer2.role });

    pass('Test users and profiles established');

    // ─── CONTROL 1: OTP VERIFICATION & PHONE STATE ──────────────────────────
    console.log(`\n${C.bold}[Control 1] OTP Verification Lifecycle & Phone-Verification State${C.reset}`);
    const unverifiedPhone = `981${Math.floor(1000000 + Math.random() * 9000000)}`;

    // Send OTP
    const sendOtpRes = await makeRequest(server, {
      path: '/api/auth/send-otp',
      method: 'POST',
    }, { phone: unverifiedPhone });

    if (sendOtpRes.statusCode === 200 && sendOtpRes.data.success) {
      pass(`POST /api/auth/send-otp succeeded: "${sendOtpRes.data.message}"`);
    } else {
      fail(`POST /api/auth/send-otp returned ${sendOtpRes.statusCode}`);
    }

    // Verify OTP with wrong code
    const wrongOtpRes = await makeRequest(server, {
      path: '/api/auth/verify-otp',
      method: 'POST',
    }, { phone: unverifiedPhone, code: '000000' });

    if (wrongOtpRes.statusCode === 400 && !wrongOtpRes.data.success) {
      pass('Incorrect OTP rejected with HTTP 400');
    } else {
      fail(`Incorrect OTP expected 400 but got ${wrongOtpRes.statusCode}`);
    }

    // 1. Registration without an OTP creates an unverified account
    const regRes = await makeRequest(server, {
      path: '/api/auth/register',
      method: 'POST',
    }, {
      phone: unverifiedPhone,
      password: 'SecurePassword123!',
      name: 'Unverified Test User',
      role: 'buyer',
    });

    if (regRes.statusCode === 201 && regRes.data.user.isPhoneVerified === false) {
      pass('1. Registration without an OTP creates an unverified account (isPhoneVerified = false)');
    } else {
      fail(`Expected isPhoneVerified = false on registration without OTP, got: ${regRes.data?.user?.isPhoneVerified}`);
    }

    // 2. Registration with isPhoneVerified: true but no OTP still creates an unverified account
    const bypassPhone = `982${Math.floor(1000000 + Math.random() * 9000000)}`;
    const bypassRegRes = await makeRequest(server, {
      path: '/api/auth/register',
      method: 'POST',
    }, {
      phone: bypassPhone,
      password: 'SecurePassword123!',
      name: 'Bypass Attempt User',
      role: 'buyer',
      isPhoneVerified: true, // Malicious client attempting to claim pre-verified state
    });

    if (bypassRegRes.statusCode === 201 && bypassRegRes.data.user.isPhoneVerified === false) {
      pass('2. Registration with isPhoneVerified: true in body but no OTP strictly creates an unverified account (Bypass neutralized)');
    } else {
      fail(`Bypass attempt succeeded! isPhoneVerified: ${bypassRegRes.data?.user?.isPhoneVerified}`);
    }

    // 3. Registration with an invalid OTP is rejected
    const invalidOtpPhone = `983${Math.floor(1000000 + Math.random() * 9000000)}`;
    generateOtp(invalidOtpPhone); // generate real OTP
    const invalidOtpRegRes = await makeRequest(server, {
      path: '/api/auth/register',
      method: 'POST',
    }, {
      phone: invalidOtpPhone,
      password: 'SecurePassword123!',
      name: 'Invalid OTP User',
      role: 'buyer',
      otp: '999999', // Incorrect OTP
    });

    if (invalidOtpRegRes.statusCode === 400 && invalidOtpRegRes.data.message?.includes('OTP verification failed')) {
      pass('3. Registration with an invalid OTP is rejected with HTTP 400');
    } else {
      fail(`Expected HTTP 400 on invalid registration OTP, got ${invalidOtpRegRes.statusCode}`);
    }

    // 4. Registration with a valid OTP marks the phone verified
    const validOtpPhone = `984${Math.floor(1000000 + Math.random() * 9000000)}`;
    const regOtp = generateOtp(validOtpPhone);
    const validOtpRegRes = await makeRequest(server, {
      path: '/api/auth/register',
      method: 'POST',
    }, {
      phone: validOtpPhone,
      password: 'SecurePassword123!',
      name: 'Valid OTP User',
      role: 'buyer',
      otp: regOtp.code,
    });

    if (validOtpRegRes.statusCode === 201 && validOtpRegRes.data.user.isPhoneVerified === true) {
      pass('4. Registration with a valid OTP marks the phone verified (isPhoneVerified = true)');
    } else {
      fail(`Expected isPhoneVerified = true on registration with valid OTP, got: ${validOtpRegRes.data?.user?.isPhoneVerified}`);
    }

    // Also verify subsequent verification via /api/auth/verify-otp transitions existing account
    const userOtp = generateOtp(unverifiedPhone);
    const validVerifyRes = await makeRequest(server, {
      path: '/api/auth/verify-otp',
      method: 'POST',
    }, { phone: unverifiedPhone, code: userOtp.code });

    if (validVerifyRes.statusCode === 200 && validVerifyRes.data.verified === true) {
      const refreshedUser = await User.findOne({ where: { phone: unverifiedPhone } });
      if (refreshedUser.isPhoneVerified === true) {
        pass('Subsequent verification via POST /api/auth/verify-otp transitions user to verified');
      } else {
        fail('Database isPhoneVerified flag did not update');
      }
    } else {
      fail(`Valid OTP verification failed with status ${validVerifyRes.statusCode}`);
    }

    // ─── CONTROL 2: JWT SECRET HARDENING & TOKEN REVOCATION (LOGOUT) ─────────
    console.log(`\n${C.bold}[Control 2] JWT Secret Hardening & Token Revocation Strategy (Logout)${C.reset}`);
    const tempUserToken = regRes.data.token;

    // Verify token currently works
    const profileBefore = await makeRequest(server, {
      path: '/api/user/profile',
      method: 'GET',
      headers: { Authorization: `Bearer ${tempUserToken}` },
    });
    if (profileBefore.statusCode === 200) {
      pass('Authenticated request succeeds with valid active JWT');
    } else {
      fail(`Expected 200 but got ${profileBefore.statusCode}`);
    }

    // Call Logout
    const logoutRes = await makeRequest(server, {
      path: '/api/auth/logout',
      method: 'POST',
      headers: { Authorization: `Bearer ${tempUserToken}` },
    });
    if (logoutRes.statusCode === 200 && logoutRes.data.success) {
      pass(`POST /api/auth/logout succeeded: "${logoutRes.data.message}"`);
    } else {
      fail(`Logout failed with status ${logoutRes.statusCode}`);
    }

    // Subsequent request with the same revoked token must fail with 401
    const profileAfter = await makeRequest(server, {
      path: '/api/user/profile',
      method: 'GET',
      headers: { Authorization: `Bearer ${tempUserToken}` },
    });
    if (profileAfter.statusCode === 401 && profileAfter.data.message.includes('revoked')) {
      pass('Subsequent request with revoked token rejected: HTTP 401 (Authentication token has been revoked)');
    } else {
      fail(`Expected 401 revoked token, got: ${profileAfter.statusCode} (${JSON.stringify(profileAfter.data)})`);
    }

    // ─── CONTROL 3: CROSS-USER IDOR PROTECTION (PRODUCTS & AI ENHANCE) ───────
    console.log(`\n${C.bold}[Control 3] Cross-User IDOR Boundaries (Products & AI Image Enhancer)${C.reset}`);
    
    // Artisan A creates a product
    const prodA = await Product.create({
      artisanId: testArtisanA.id,
      name: "Artisan A's Sacred Terracotta Vessel",
      price: 2400,
      status: 'PUBLISHED',
      category: 'Pottery',
    });

    // Artisan B attempts to update Artisan A's product
    const idorProductUpdate = await makeRequest(server, {
      path: `/api/products/${prodA.id}`,
      method: 'PUT',
      headers: { Authorization: `Bearer ${artisanTokenB}` },
    }, { price: 9999 });

    if (idorProductUpdate.statusCode === 403) {
      pass('Cross-artisan product update blocked: HTTP 403 Forbidden');
    } else {
      fail(`Expected 403 on cross-artisan product update, got ${idorProductUpdate.statusCode}`);
    }

    // Artisan B attempts to enhance image targeting Artisan A's product
    const validJpgHeader = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x60]);
    const idorEnhance = await makeMultipartRequest(
      server,
      '/api/ai/enhance-image',
      artisanTokenB,
      'image',
      'test.jpg',
      validJpgHeader,
      'image/jpeg',
      { productId: prodA.id }
    );

    if (idorEnhance.statusCode === 403) {
      pass('Cross-artisan AI image enhancement blocked: HTTP 403 Forbidden');
    } else {
      fail(`Expected 403 on cross-artisan AI image enhancement, got ${idorEnhance.statusCode}`);
    }

    // ─── CONTROL 4: REVERSE-BID ACCESS AUTHORIZATION & ARTISAN PII REDACTION ──
    console.log(`\n${C.bold}[Control 4] Reverse-Bid Authorization & Artisan Phone PII Protection${C.reset}`);

    // Buyer 1 creates a requirement
    const req1 = await Requirement.create({
      buyerId: testBuyer1.id,
      productRequired: '50 Handloom Pochampally Silk Dupattas',
      category: 'Textiles',
      targetPrice: 1500,
      quantity: 50,
      deliveryLocation: 'New Delhi',
      status: 'OPEN',
    });

    // Artisan B submits a reverse bid
    const revBid = await ReverseBid.create({
      requirementId: req1.id,
      artisanId: testArtisanB.id,
      bidPrice: 1450,
      quantityFulfillable: 50,
      completionTimeDays: 14,
      status: 'SUBMITTED',
      matchScore: 88,
    });

    // Buyer 2 (competing buyer) attempts to view bids -> 403 Forbidden
    const unauthBidView = await makeRequest(server, {
      path: `/api/requirements/${req1.id}/bids`,
      method: 'GET',
      headers: { Authorization: `Bearer ${buyerToken2}` },
    });
    if (unauthBidView.statusCode === 403) {
      pass('Unauthorized buyer viewing reverse bids blocked: HTTP 403 Forbidden');
    } else {
      fail(`Expected 403 on unauthorized reverse-bid view, got ${unauthBidView.statusCode}`);
    }

    // Buyer 1 (requirement owner) views bids -> 200 OK, verify phone is redacted
    const ownerBidView = await makeRequest(server, {
      path: `/api/requirements/${req1.id}/bids`,
      method: 'GET',
      headers: { Authorization: `Bearer ${buyerToken1}` },
    });
    if (ownerBidView.statusCode === 200 && ownerBidView.data.bids?.length > 0) {
      const bidItem = ownerBidView.data.bids[0];
      if (bidItem.artisan && bidItem.artisan.name && !bidItem.artisan.phone) {
        pass('Requirement owner can view reverse bids, and artisan personal phone number is strictly REDACTED');
      } else {
        fail(`Artisan phone was leaked in reverse bids response: ${JSON.stringify(bidItem.artisan)}`);
      }
    } else {
      fail(`Owner reverse bid query failed with status ${ownerBidView.statusCode}`);
    }

    // ─── CONTROL 5: ORDER STATE TRANSITIONS & PAYMENT TAMPERING PREVENTION ───
    console.log(`\n${C.bold}[Control 5] Order State Transitions & Payment Tampering Prevention${C.reset}`);

    const order = await Order.create({
      buyerId: testBuyer1.id,
      artisanId: testArtisanA.id,
      productId: prodA.id,
      quantity: 1,
      price: 2400,
      shippingAddress: '123 Heritage Lane, Jaipur',
      status: 'Confirmed',
      paymentStatus: 'PENDING',
    });

    // Buyer attempts to advance order status to 'Shipped' -> 403 Forbidden
    const buyerAdvance = await makeRequest(server, {
      path: `/api/orders/${order.id}/status`,
      method: 'PUT',
      headers: { Authorization: `Bearer ${buyerToken1}` },
    }, { status: 'Shipped' });

    if (buyerAdvance.statusCode === 403) {
      pass('Buyer unauthorized order status advancement blocked: HTTP 403 Forbidden');
    } else {
      fail(`Expected 403 on buyer advancing order status, got ${buyerAdvance.statusCode}`);
    }

    // Buyer attempts to tamper payment status to 'PAID' -> 403 Forbidden
    const buyerPayTamper = await makeRequest(server, {
      path: `/api/orders/${order.id}/status`,
      method: 'PUT',
      headers: { Authorization: `Bearer ${buyerToken1}` },
    }, { status: 'Confirmed', paymentStatus: 'PAID' });

    if (buyerPayTamper.statusCode === 403) {
      pass('Buyer unauthorized paymentStatus modification blocked: HTTP 403 Forbidden (Recorded in SAM)');
    } else {
      fail(`Expected 403 on buyer modifying paymentStatus, got ${buyerPayTamper.statusCode}`);
    }

    // Fulfilling artisan attempts illegal status jump ('Confirmed' -> 'Delivered') -> 400 Bad Request
    const jumpStatus = await makeRequest(server, {
      path: `/api/orders/${order.id}/status`,
      method: 'PUT',
      headers: { Authorization: `Bearer ${artisanTokenA}` },
    }, { status: 'Delivered' });

    if (jumpStatus.statusCode === 400) {
      pass('Illegal order status jump rejected: HTTP 400 (Must advance sequentially)');
    } else {
      fail(`Expected 400 on illegal status jump, got ${jumpStatus.statusCode}`);
    }

    // Fulfilling artisan advances to next sequential step ('Confirmed' -> 'In Production') -> 200 OK
    const legalAdvance = await makeRequest(server, {
      path: `/api/orders/${order.id}/status`,
      method: 'PUT',
      headers: { Authorization: `Bearer ${artisanTokenA}` },
    }, { status: 'In Production' });

    if (legalAdvance.statusCode === 200 && legalAdvance.data.order.status === 'In Production') {
      pass('Fulfilling artisan successfully advanced status to "In Production"');
    } else {
      fail(`Legal status update failed with status ${legalAdvance.statusCode}`);
    }

    // ─── CONTROL 6: SECURE MEDIA PROCESSING & MAGIC BYTES ENFORCEMENT ─────────
    console.log(`\n${C.bold}[Control 6] Secure Media Processing & Magic Bytes File Signature Enforcement${C.reset}`);

    // Test 1: Dangerous file extension (e.g. .html disguised upload)
    const htmlPayload = Buffer.from('<html><body><script>alert("XSS")</script></body></html>');
    const dangerousExtRes = await makeMultipartRequest(
      server,
      '/api/ai/enhance-image',
      artisanTokenA,
      'image',
      'exploit.html',
      htmlPayload,
      'text/html'
    );
    if (dangerousExtRes.statusCode === 400) {
      pass('Dangerous file extension (.html) rejected by strict extension whitelist: HTTP 400');
    } else {
      fail(`Expected 400 for dangerous extension, got ${dangerousExtRes.statusCode}`);
    }

    // Test 2: Spoofed file (named test.jpg but content is plain ASCII script text)
    const spoofedJpgPayload = Buffer.from('<?php echo "malicious executable content"; ?>');
    const spoofedRes = await makeMultipartRequest(
      server,
      '/api/ai/enhance-image',
      artisanTokenA,
      'image',
      'malicious.jpg',
      spoofedJpgPayload,
      'image/jpeg'
    );
    if (spoofedRes.statusCode === 400 && spoofedRes.data.message.includes('signature does not match')) {
      pass('Spoofed file signature detected and neutralized: HTTP 400 (Magic bytes validation failed)');
    } else {
      fail(`Expected 400 for spoofed magic bytes, got ${spoofedRes.statusCode}`);
    }

    // Test 3: Valid JPEG file with authentic FF D8 FF signature
    const legitimateJpg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01, 0x01, 0x00, 0x60, 0x00, 0x00]);
    const validUploadRes = await makeMultipartRequest(
      server,
      '/api/ai/enhance-image',
      artisanTokenA,
      'image',
      'valid_craft.jpg',
      legitimateJpg,
      'image/jpeg'
    );
    if (validUploadRes.statusCode === 200 && validUploadRes.data.originalImageUrl) {
      pass(`Legitimate JPEG upload passed magic byte checks: "${validUploadRes.data.originalImageUrl}"`);
      // Verify safe UUID filename
      const savedBasename = path.basename(validUploadRes.data.originalImageUrl);
      const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/i.test(savedBasename);
      if (isUuid) {
        pass('Uploaded file stored with safe random UUID filename (Path traversal mitigated)');
      } else {
        fail(`Filename was not sanitized as UUID: ${savedBasename}`);
      }
    } else {
      fail(`Valid JPEG upload failed with status ${validUploadRes.statusCode}`);
    }

    // ─── CONTROL 7: STATIC UPLOAD SECURITY HEADERS & EXTENSION RESTRICTIONS ───
    console.log(`\n${C.bold}[Control 7] Static Upload Security Headers (nosniff, CSP sandbox, type filter)${C.reset}`);

    // Request a legitimate image file from /uploads/
    const sampleUploadRes = await makeRequest(server, {
      path: validUploadRes.data.originalImageUrl,
      method: 'GET',
    });

    if (sampleUploadRes.headers['x-content-type-options'] === 'nosniff') {
      pass('Header verified: X-Content-Type-Options = nosniff');
    } else {
      fail('Missing X-Content-Type-Options: nosniff on /uploads');
    }

    if (sampleUploadRes.headers['content-security-policy']?.includes('sandbox')) {
      pass('Header verified: Content-Security-Policy contains sandbox restriction');
    } else {
      fail('Missing or incomplete Content-Security-Policy sandbox on /uploads');
    }

    // Attempt to access disallowed static extension (e.g. /uploads/test.html or /uploads/.env)
    const forbiddenStatic = await makeRequest(server, {
      path: '/uploads/malicious_probe.html',
      method: 'GET',
    });
    if (forbiddenStatic.statusCode === 403) {
      pass('Request for disallowed file type under /uploads blocked: HTTP 403 Forbidden');
    } else {
      fail(`Expected 403 for disallowed static extension, got ${forbiddenStatic.statusCode}`);
    }

    // ─── CONTROL 8: AUCTION BIDDER PRIVACY & IDENTITY MASKING ────────────────
    console.log(`\n${C.bold}[Control 8] Auction Bidder Privacy & Public Identity Masking${C.reset}`);

    const auction = await Auction.create({
      productId: prodA.id,
      artisanId: testArtisanA.id,
      basePrice: 2000,
      minBidIncrement: 100,
      startTime: new Date(Date.now() - 3600000).toISOString(),
      endTime: new Date(Date.now() + 86400000).toISOString(),
      status: 'ACTIVE',
    });

    // Buyer 1 places a bid
    const bidPlaceRes = await makeRequest(server, {
      path: `/api/auctions/${auction.id}/bids`,
      method: 'POST',
      headers: { Authorization: `Bearer ${buyerToken1}` },
    }, { amount: 2200 });

    if (bidPlaceRes.statusCode === 201) {
      pass('Buyer 1 successfully placed bid on active auction');
    } else {
      fail(`Bid placement failed with status ${bidPlaceRes.statusCode}`);
    }

    // Unauthenticated public visitor queries the auction
    const publicAuctionRes = await makeRequest(server, {
      path: `/api/auctions/${auction.id}`,
      method: 'GET',
    });

    if (publicAuctionRes.statusCode === 200 && publicAuctionRes.data.auction.bids?.length > 0) {
      const publicBid = publicAuctionRes.data.auction.bids[0];
      if (publicBid.bidder.name.startsWith('Bidder #') && !publicBid.bidder.id && publicBid.bidderId === '[REDACTED]' && !publicBid.bidder.phone) {
        pass('Public / Unauthenticated view: Bidder name masked as "Bidder #1", UUID and phone strictly redacted');
      } else {
        fail(`Public viewer exposed private bidder information: ${JSON.stringify(publicBid)}`);
      }
    } else {
      fail(`Public auction view failed with status ${publicAuctionRes.statusCode}`);
    }

    // Competing Buyer 2 queries the auction
    const competitorAuctionRes = await makeRequest(server, {
      path: `/api/auctions/${auction.id}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${buyerToken2}` },
    });

    const competitorBid = competitorAuctionRes.data.auction.bids[0];
    if (competitorBid.bidder.name.startsWith('Bidder #') && competitorBid.bidderId === '[REDACTED]') {
      pass('Competing buyer view: Other bidder identity masked as "Bidder #1" (Anti-sniping/collusion preserved)');
    } else {
      fail(`Competing buyer exposed bidder identity: ${JSON.stringify(competitorBid)}`);
    }

    // Auction Artisan Owner queries the auction -> sees full buyer details for fulfillment
    const ownerAuctionRes = await makeRequest(server, {
      path: `/api/auctions/${auction.id}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${artisanTokenA}` },
    });

    const ownerBid = ownerAuctionRes.data.auction.bids[0];
    if (ownerBid.bidder.name === 'Verified Buyer One') {
      pass('Artisan owner view: Genuine bidder name accessible for post-auction fulfillment');
    } else {
      fail(`Artisan owner could not see legitimate bidder name: ${JSON.stringify(ownerBid)}`);
    }

    // ─── CONTROL 9: DATABASE TLS CONFIGURATION AUDIT ─────────────────────────
    console.log(`\n${C.bold}[Control 9] Database TLS Strict Certificate Verification Configuration${C.reset}`);

    // Verify config logic in database.js
    const dbConfigSource = fs.readFileSync(path.resolve(__dirname, '../config/database.js'), 'utf8');
    if (dbConfigSource.includes("rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false'") && !dbConfigSource.includes('rejectUnauthorized: false')) {
      pass('Database TLS configuration verified: rejectUnauthorized defaults to true (strict certificate check)');
    } else {
      fail('Database TLS contains insecure default rejectUnauthorized: false');
    }

    // ─── CONTROL 10: BID INTEGRITY HMAC GENERATION & TAMPER DETECTION ─────────
    console.log(`\n${C.bold}[Control 10] Cryptographic HMAC-SHA256 Bid Integrity & Tamper Detection${C.reset}`);

    const storedBid = await Bid.findOne({ where: { auctionId: auction.id } });
    if (storedBid && storedBid.integrityHash && storedBid.integrityHash.length === 64) {
      pass(`Stored bid record contains 64-char HMAC-SHA256 integrity signature: ${storedBid.integrityHash}`);
    } else {
      fail(`Stored bid missing valid integrityHash: ${storedBid?.integrityHash}`);
    }

    // Verify mathematical integrity of authentic bid
    const integrityCheck = verifyBidIntegrity(storedBid);
    if (integrityCheck.verified && integrityCheck.reason === 'VALID') {
      pass('Mathematical HMAC verification passed: Bid record is untampered and authentic');
    } else {
      fail(`Bid verification failed on authentic bid: ${integrityCheck.reason}`);
    }

    // Simulate an unauthorized database tampering attempt (modifying bid amount directly in DB)
    const originalAmount = storedBid.amount;
    storedBid.amount = 9999.0; // Tampered amount
    const tamperedCheck = verifyBidIntegrity(storedBid);
    if (!tamperedCheck.verified && tamperedCheck.reason === 'CONTENT_INTEGRITY_TAMPERED') {
      pass('Tamper Detection: Tampered bid amount immediately flagged by HMAC verification (CONTENT_INTEGRITY_TAMPERED)');
    } else {
      fail('Tamper detection failed to flag altered bid amount');
    }
    // Restore
    storedBid.amount = originalAmount;

    // ─── CONTROL 11: SAM SECURITY EVENT AUDIT TRAIL & PRIVACY REDACTION ──────
    console.log(`\n${C.bold}[Control 11] SAM Audit Trail, Privacy-Conscious Redaction & Dashboard${C.reset}`);

    // Verify admin access enforcement
    const nonAdminEvents = await makeRequest(server, {
      path: '/api/admin/security-events',
      method: 'GET',
      headers: { Authorization: `Bearer ${buyerToken1}` },
    });
    if (nonAdminEvents.statusCode === 403) {
      pass('SAM Security Events API strictly requires admin role (Non-admin: HTTP 403)');
    } else {
      fail(`Expected 403 for non-admin on security-events, got ${nonAdminEvents.statusCode}`);
    }

    const adminEvents = await makeRequest(server, {
      path: `/api/admin/security-events?startDate=${encodeURIComponent(testStartTime.toISOString())}`,
      method: 'GET',
      headers: { Authorization: `Bearer ${adminToken}` },
    });
    if (adminEvents.statusCode === 200 && adminEvents.data.events) {
      pass(`Admin successfully accessed SAM event stream (${adminEvents.data.events.length} events logged in test session)`);
      
      // Check privacy redaction on all session events
      let unmaskedPhoneFound = false;
      let rawSecretFound = false;
      for (const ev of adminEvents.data.events) {
        if (ev.metadata) {
          const str = JSON.stringify(ev.metadata);
          if (str.includes('SecurePassword123!') || str.includes('dev_secret_change_me')) {
            rawSecretFound = true;
          }
          if (ev.metadata.targetPhone && !ev.metadata.targetPhone.includes('*') && ev.metadata.targetPhone.length >= 10) {
            unmaskedPhoneFound = true;
          }
        }
      }

      if (!rawSecretFound) {
        pass('Audit trail verifies zero passwords, secrets, or raw JWTs leaked in metadata');
      } else {
        fail('Raw password or secret found in security event metadata');
      }

      if (!unmaskedPhoneFound) {
        pass('Audit trail verifies targetPhone values are masked (e.g. 981****99) preserving privacy');
      } else {
        fail('Unmasked phone number found in event metadata');
      }
    } else {
      fail(`Admin security events query failed with status ${adminEvents.statusCode}`);
    }

    // Verify Security Dashboard Data Aggregation
    const dashboardData = await getSecurityDashboardData();
    if (dashboardData && dashboardData.summary && typeof dashboardData.summary.totalEvents === 'number') {
      pass(`Security Dashboard Aggregation verified (Total Events: ${dashboardData.summary.totalEvents}, Low: ${dashboardData.summary.low}, High: ${dashboardData.summary.high}, Critical: ${dashboardData.summary.critical})`);
    } else {
      fail('Security Dashboard Data failed to aggregate');
    }

    // ─── FINAL CONCLUSION ────────────────────────────────────────────────────
    header('AUDIT CONCLUSION: ALL 11 CYBERSECURITY CONTROLS VERIFIED (100% PASS)');

  } finally {
    server.close();
  }
}

if (require.main === module) {
  runCybersecurityTests().catch((err) => {
    console.error('\nTest runner failed:', err);
    process.exit(1);
  });
}

module.exports = { runCybersecurityTests };
