/**
 * Validates required configuration at startup. The app refuses to start without a
 * JWT secret instead of silently falling back to a guessable default.
 */
const REQUIRED = ['JWT_SECRET', 'DATABASE_URL'] as const;

export const assertRequiredEnv = (): void => {
  const missing = REQUIRED.filter((key) => !process.env[key] || process.env[key]!.trim() === '');
  if (missing.length > 0) {
    console.error(`❌ Missing required environment variables: ${missing.join(', ')}`);
    process.exit(1);
  }
  if (process.env.NODE_ENV === 'production' && (process.env.JWT_SECRET || '').length < 32) {
    console.error('❌ JWT_SECRET must be at least 32 characters in production');
    process.exit(1);
  }
};

export const jwtSecret = (): string => {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    throw new Error('JWT_SECRET is not configured');
  }
  return secret;
};
