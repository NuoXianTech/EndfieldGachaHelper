import { isIP } from 'node:net';

/** Only explicitly configured proxy addresses may supply the client IP for rate limiting. */
export function trustedProxies(value: unknown): false | string[] {
  if (value === undefined || value === '') return false;
  if (typeof value !== 'string')
    throw new Error('TRUST_PROXY must be a list of IP addresses or CIDRs');
  const addresses = value.split(',').map((address) => address.trim());
  for (const address of addresses) {
    const [ip, prefix, extra] = address.split('/');
    const version = isIP(ip ?? '');
    if (
      !version ||
      extra !== undefined ||
      (prefix !== undefined &&
        (!/^\d+$/.test(prefix) || Number(prefix) > (version === 4 ? 32 : 128)))
    )
      throw new Error('TRUST_PROXY must contain valid IP addresses or CIDRs');
  }
  return addresses;
}
