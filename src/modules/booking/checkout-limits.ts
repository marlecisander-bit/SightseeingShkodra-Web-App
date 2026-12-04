import 'server-only';
import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

export function checkoutNetworkKey(request: Request, secret: string) {
  const ip = process.env.VERCEL === '1' ? request.headers.get('x-vercel-forwarded-for') : null;
  let network = 'unknown';
  if (ip && isIP(ip) === 4) network = ip;
  if (ip && !ip.includes('%') && isIP(ip) === 6) {
    const canonical = new URL(`http://[${ip}]`).hostname.slice(1, -1);
    const [left, right] = canonical.split('::');
    const prefix = left ? left.split(':') : [];
    const suffix = right ? right.split(':') : [];
    network = canonical.startsWith('::ffff:')
      ? canonical
      : [...prefix, ...Array<string>(8 - prefix.length - suffix.length).fill('0'), ...suffix].slice(0, 4).join(':');
  }
  return createHmac('sha256', secret).update(`checkout-network:${network}`).digest('hex');
}
