/**
 * The site is static files. This Worker answers one address, /api/region,
 * and hands everything else to them untouched.
 *
 * /api/region says whether this visitor is somewhere that needs consent
 * before an anonymous ID is stored on their device (the EU and EEA, the UK
 * and Switzerland). Only that yes or no is returned, never the country, and
 * nothing is logged. An unknown country (none, XX, or T1 for Tor) counts as yes.
 */

interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> }
}

// EU 27, EU regions overseas, EEA, the UK with its Crown Dependencies and Gibraltar, Switzerland.
const ASK = new Set([
  'AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU',
  'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE',
  'GF', 'GP', 'MQ', 'RE', 'YT', 'MF', 'AX',
  'IS', 'LI', 'NO',
  'GB', 'GG', 'JE', 'IM', 'GI',
  'CH',
])

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url)
    if (url.pathname === '/api/region') {
      const country = (request as Request & { cf?: { country?: string } }).cf?.country
      const ask = !country || !/^[A-Z]{2}$/.test(country) || country === 'XX' || country === 'T1' || ASK.has(country)
      return Response.json({ ask }, { headers: { 'Cache-Control': 'private, no-store' } })
    }
    return env.ASSETS.fetch(request)
  },
}
