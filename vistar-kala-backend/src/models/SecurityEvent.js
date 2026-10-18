const { DataTypes } = require('sequelize');
const sequelize = require('../config/database');

const SecurityEvent = sequelize.define('SecurityEvent', {
  id: {
    type: DataTypes.UUID,
    defaultValue: DataTypes.UUIDV4,
    primaryKey: true,
  },
  eventType: {
    type: DataTypes.ENUM(
      'FAILED_LOGIN',
      'UNAUTHORIZED_ACCESS',
      'RATE_LIMIT_HIT',
      'SUSPICIOUS_BID',
      'SUSPICIOUS_ORDER',
      'IDOR_ATTEMPT',
      'INJECTION_PROBE',
      'UNSAFE_UPLOAD',
      'BID_INTEGRITY_VIOLATION',
      'ADAPTIVE_MITIGATION_APPLIED',
      'ADAPTIVE_MITIGATION_EXPIRED'
    ),
    allowNull: false,
  },
  severity: {
    type: DataTypes.ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL'),
    defaultValue: 'LOW',
    allowNull: false,
  },
  ipAddress: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  userAgent: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  userId: {
    type: DataTypes.UUID,
    allowNull: true,
  },
  route: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  path: {
    type: DataTypes.VIRTUAL,
    get() {
      return this.getDataValue('route');
    },
    set(val) {
      this.setDataValue('route', val);
    },
  },
  method: {
    type: DataTypes.STRING,
    allowNull: true,
  },
  riskScore: {
    type: DataTypes.INTEGER,
    defaultValue: 0,
  },
  metadata: {
    type: DataTypes.JSON,
    allowNull: true,
  },
  previousHash: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
  recordHash: {
    type: DataTypes.STRING(64),
    allowNull: true,
  },
}, {
  tableName: 'security_events',
  timestamps: true,
  updatedAt: false, // Security event records are immutable audit entries
});

module.exports = SecurityEvent;
