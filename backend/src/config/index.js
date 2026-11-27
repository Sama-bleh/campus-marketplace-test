// Loads configuration ONCE, before the app handles its first request.
//
//  - On your laptop: values come from backend/.env (loaded by server.js with dotenv).
//  - On Lambda:      if SECRET_ID is set, the secrets are read from AWS Secrets Manager
//                    (like Lab 8's social-app/config) and copied into process.env.
//                    Values already set as Lambda environment variables win.
//
// Why Secrets Manager instead of plain Lambda environment variables?
//  Environment variables are visible to anyone who can open the function in the console.
//  Secrets Manager stores them encrypted, and IAM decides exactly which role may read them.
const logger = require('../utils/logger');

const REQUIRED = ['DATABASE_URL', 'JWT_SECRET'];
let loaded = false;

async function loadFromSecretsManager(secretId) {
  // Required lazily so local development does not need AWS at all.
  const { SecretsManagerClient, GetSecretValueCommand } = require('@aws-sdk/client-secrets-manager');
  const client = new SecretsManagerClient({});
  const result = await client.send(new GetSecretValueCommand({ SecretId: secretId }));
  const values = JSON.parse(result.SecretString || '{}');
  for (const [key, value] of Object.entries(values)) {
    if (process.env[key] === undefined || process.env[key] === '') {
      process.env[key] = String(value);
    }
  }
  logger.info('CONFIG_LOADED', { source: 'secretsmanager', keys: Object.keys(values) }); // names only, never values
}

async function loadConfig() {
  if (loaded) return;

  const secretId = (process.env.SECRET_ID || '').trim();
  if (secretId) {
    try {
      await loadFromSecretsManager(secretId);
    } catch (error) {
      // If the values were also given as env vars we can still run; otherwise fail loudly.
      logger.error('CONFIG_SECRETS_FAILED', { secretId, message: error.message });
    }
  }

  const missing = REQUIRED.filter((key) => !process.env[key]);
  if (missing.length > 0) {
    throw new Error(`Missing required configuration: ${missing.join(', ')}`);
  }
  loaded = true;
}

function setting(name, fallback) {
  const value = process.env[name];
  return value === undefined || value === '' ? fallback : value;
}

module.exports = { loadConfig, setting };
