const { Sequelize } = require('sequelize');
const path = require('path');
require('dotenv').config();

const dialect = process.env.DB_DIALECT || 'sqlite';

let sequelize;

if (dialect === 'postgres') {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error('DB_DIALECT is postgres but DATABASE_URL is not set');
  }
  let ssl = false;
  if (process.env.DB_SSL === 'true') {
    ssl = {
      require: true,
      // Default to strict certificate verification; require explicit opt-out if needed
      rejectUnauthorized: process.env.DB_SSL_REJECT_UNAUTHORIZED !== 'false',
    };
    if (process.env.DB_SSL_CA) {
      ssl.ca = process.env.DB_SSL_CA;
    }
  }

  sequelize = new Sequelize(connectionString, {
    dialect: 'postgres',
    logging: false,
    dialectOptions: {
      ssl,
    },
  });
} else {
  const storagePath = process.env.DB_STORAGE
    ? path.resolve(process.cwd(), process.env.DB_STORAGE)
    : path.resolve(process.cwd(), 'data', 'vistarkala.sqlite');

  sequelize = new Sequelize({
    dialect: 'sqlite',
    storage: storagePath,
    logging: false,
  });
}

module.exports = sequelize;
