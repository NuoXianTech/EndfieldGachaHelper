import { trustedProxies } from './trusted-proxies';

export function validateEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (typeof nodeEnv !== 'string' || !['development', 'test', 'production'].includes(nodeEnv))
    throw new Error('NODE_ENV must be development, test or production');
  trustedProxies(env.TRUST_PROXY);
  for (const key of ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET']) {
    const value = env[key];
    if (
      typeof value !== 'string' ||
      !value.trim() ||
      /CHANGE_ME|dev-access-secret|dev-refresh-secret/.test(value)
    ) {
      throw new Error(`Configure ${key} in the server .env before starting`);
    }
  }
  if (
    ![env.JWT_ACCESS_SECRET, env.JWT_REFRESH_SECRET].every((value) => String(value).length >= 32) ||
    env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET
  ) {
    throw new Error('JWT secrets must be different and each contain at least 32 characters');
  }
  const port = Number(env.PORT ?? 3011);
  if (!Number.isInteger(port) || port < 1 || port > 65535)
    throw new Error('PORT must be a valid TCP port');
  const smtpKeys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASS'];
  const smtp = smtpKeys.map((key) => env[key]);
  if (
    smtp.some((value) => typeof value === 'string' && value.trim()) &&
    smtp.some(
      (value) => typeof value !== 'string' || !value.trim() || /CHANGE_ME|example\.com/.test(value),
    )
  ) {
    throw new Error(
      'Configure all SMTP_HOST, SMTP_USER and SMTP_PASS values, or leave all three empty',
    );
  }
  return { ...env, NODE_ENV: nodeEnv, PORT: port };
}
