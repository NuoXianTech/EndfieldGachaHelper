import { trustedProxies } from './trusted-proxies';

export function validateEnvironment(env: Record<string, unknown>): Record<string, unknown> {
  const nodeEnv = env.NODE_ENV ?? 'development';
  if (typeof nodeEnv !== 'string' || !['development', 'test', 'production'].includes(nodeEnv))
    throw new Error('NODE_ENV must be development, test or production');
  trustedProxies(env.TRUST_PROXY);
  const adminEnabled = env.ADMIN_ENABLED === 'true';
  if (
    env.ADMIN_ENABLED !== undefined &&
    (typeof env.ADMIN_ENABLED !== 'string' || !['true', 'false', ''].includes(env.ADMIN_ENABLED))
  )
    throw new Error('ADMIN_ENABLED must be true or false');
  if (
    adminEnabled &&
    (typeof env.ADMIN_USERNAME !== 'string' ||
      !env.ADMIN_USERNAME.trim() ||
      env.ADMIN_USERNAME.length > 100 ||
      typeof env.ADMIN_PASSWORD !== 'string' ||
      env.ADMIN_PASSWORD.length < 1 ||
      env.ADMIN_PASSWORD.length > 256 ||
      env.ADMIN_PASSWORD === 'CHANGE_ME')
  )
    throw new Error(
      'Set ADMIN_USERNAME and a nonempty ADMIN_PASSWORD (up to 256 characters) before enabling admin',
    );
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
  const turnstileKeys = ['TURNSTILE_SITE_KEY', 'TURNSTILE_SECRET_KEY', 'TURNSTILE_HOSTNAMES'];
  const turnstile = turnstileKeys.map((key) => env[key]);
  if (turnstile.some((value) => value !== undefined && value !== '')) {
    if (
      turnstile.some(
        (value) => typeof value !== 'string' || !value.trim() || /CHANGE_ME/.test(value),
      )
    )
      throw new Error(
        'Configure all TURNSTILE_SITE_KEY, TURNSTILE_SECRET_KEY and TURNSTILE_HOSTNAMES, or leave all three empty',
      );
    for (const key of turnstileKeys.slice(0, 2)) {
      if (!/^[A-Za-z0-9_-]{1,256}$/.test(String(env[key]).trim()))
        throw new Error(`${key} must be a valid Turnstile key`);
    }
    const hosts = String(env.TURNSTILE_HOSTNAMES)
      .split(',')
      .map((host) => host.trim());
    if (
      hosts.some(
        (host) =>
          host.length > 253 ||
          !host.split('.').every((label) => /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/i.test(label)),
      )
    )
      throw new Error(
        'TURNSTILE_HOSTNAMES must contain exact hostnames without protocol, port, path or wildcards',
      );
  }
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
