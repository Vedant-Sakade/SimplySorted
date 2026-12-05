// Money: which currencies there are, how a sum is written, and which one a visitor probably uses.
// Everything is worked out on this device; nothing asks a server where the visitor is.

export const CODES = ('AED AFN ALL AMD AOA ARS AUD AWG AZN BAM BBD BDT BHD BIF BMD BND BOB BRL BSD BTN BWP BYN BZD CAD CDF CHF CLP CNY COP CRC CUP CVE CZK DJF DKK DOP DZD '
  + 'EGP ERN ETB EUR FJD FKP GBP GEL GHS GIP GMD GNF GTQ GYD HKD HNL HTG HUF IDR ILS INR IQD IRR ISK JMD JOD JPY KES KGS KHR KMF KPW KRW KWD KYD KZT LAK LBP LKR LRD LSL LYD '
  + 'MAD MDL MGA MKD MMK MNT MOP MRU MUR MVR MWK MXN MYR MZN NAD NGN NIO NOK NPR NZD OMR PAB PEN PGK PHP PKR PLN PYG QAR RON RSD RUB RWF SAR SBD SCR SDG SEK SGD SHP SLE SOS SRD SSP STN SYP SZL '
  + 'THB TJS TMT TND TOP TRY TTD TWD TZS UAH UGX USD UYU UZS VES VND VUV WST XAF XCD XCG XOF XPF YER ZAR ZMW ZWG').split(' ');
export const COMMON = ['INR', 'USD', 'EUR', 'GBP', 'AED', 'SAR', 'CAD', 'AUD', 'SGD', 'NZD', 'JPY', 'CNY', 'HKD', 'CHF', 'ZAR', 'BRL'];

// Signs used instead of the three letters. Every one here can also be drawn in the downloaded PDF.
const SIGNS = { USD: '$', EUR: '€', GBP: '£', JPY: '¥', CNY: 'CN¥', INR: '₹', CAD: 'C$', AUD: 'A$', NZD: 'NZ$', HKD: 'HK$', SGD: 'S$', BRL: 'R$', MXN: 'MX$', KRW: '₩', RUB: '₽', TRY: '₺', VND: '₫', NGN: '₦', PHP: '₱', UAH: '₴', KZT: '₸', MNT: '₮', LAK: '₭', PYG: '₲', GHS: 'GH₵', CRC: '₡', AZN: '₼', GEL: '₾' };
export const signOf = code => SIGNS[code] || '';

export const places = code => { try { return new Intl.NumberFormat('en', { style: 'currency', currency: code }).resolvedOptions().maximumFractionDigits; } catch { return 2; } };

export const GROUPINGS = [['auto', 'Usual for the currency'], ['en', '1,234,567.89'], ['in', '12,34,567.89'], ['eu', '1.234.567,89'], ['space', '1 234 567,89']];
const LAKH = new Set(['INR', 'NPR', 'PKR', 'BDT']);
export function figure(n, code, grouping = 'auto') {
  const style = grouping === 'auto' || !grouping ? (LAKH.has(code) ? 'in' : 'en') : grouping, d = places(code);
  const text = n.toLocaleString(style === 'in' ? 'en-IN' : 'en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
  if (style !== 'eu' && style !== 'space') return text;
  return text.replace(/[.,]/g, c => c === '.' ? ',' : style === 'eu' ? '.' : '\u00a0');
}

let names;
export const currencyName = code => { try { return (names ||= new Intl.DisplayNames(['en'], { type: 'currency' })).of(code) || code; } catch { return code; } };

const ZONES = {
  INR: ['Asia/Kolkata', 'Asia/Calcutta'], GBP: ['Europe/London'], AED: ['Asia/Dubai'], SAR: ['Asia/Riyadh'], SGD: ['Asia/Singapore'], HKD: ['Asia/Hong_Kong'], JPY: ['Asia/Tokyo'], CNY: ['Asia/Shanghai'],
  PKR: ['Asia/Karachi'], BDT: ['Asia/Dhaka'], NPR: ['Asia/Kathmandu', 'Asia/Katmandu'], LKR: ['Asia/Colombo'], MYR: ['Asia/Kuala_Lumpur'], IDR: ['Asia/Jakarta'], PHP: ['Asia/Manila'], THB: ['Asia/Bangkok'], VND: ['Asia/Ho_Chi_Minh', 'Asia/Saigon'], KRW: ['Asia/Seoul'],
  QAR: ['Asia/Qatar'], KWD: ['Asia/Kuwait'], OMR: ['Asia/Muscat'], BHD: ['Asia/Bahrain'], ILS: ['Asia/Jerusalem'],
  USD: ['America/New_York', 'America/Chicago', 'America/Denver', 'America/Los_Angeles', 'America/Phoenix', 'America/Anchorage', 'Pacific/Honolulu'],
  CAD: ['America/Toronto', 'America/Vancouver', 'America/Edmonton', 'America/Winnipeg', 'America/Halifax'],
  AUD: ['Australia/Sydney', 'Australia/Melbourne', 'Australia/Brisbane', 'Australia/Perth', 'Australia/Adelaide', 'Australia/Hobart', 'Australia/Darwin'], NZD: ['Pacific/Auckland'],
  EUR: ['Europe/Paris', 'Europe/Berlin', 'Europe/Madrid', 'Europe/Rome', 'Europe/Amsterdam', 'Europe/Brussels', 'Europe/Vienna', 'Europe/Dublin', 'Europe/Lisbon', 'Europe/Athens', 'Europe/Helsinki'],
  CHF: ['Europe/Zurich'], SEK: ['Europe/Stockholm'], NOK: ['Europe/Oslo'], DKK: ['Europe/Copenhagen'], PLN: ['Europe/Warsaw'], CZK: ['Europe/Prague'], TRY: ['Europe/Istanbul'], RUB: ['Europe/Moscow'], UAH: ['Europe/Kyiv', 'Europe/Kiev'],
  BRL: ['America/Sao_Paulo'], MXN: ['America/Mexico_City'], ARS: ['America/Argentina/Buenos_Aires', 'America/Buenos_Aires'], COP: ['America/Bogota'], CLP: ['America/Santiago'], PEN: ['America/Lima'],
  ZAR: ['Africa/Johannesburg'], NGN: ['Africa/Lagos'], KES: ['Africa/Nairobi'], EGP: ['Africa/Cairo'], GHS: ['Africa/Accra'],
};
const REGIONS = { IN: 'INR', US: 'USD', GB: 'GBP', CA: 'CAD', AU: 'AUD', NZ: 'NZD', AE: 'AED', SA: 'SAR', SG: 'SGD', HK: 'HKD', JP: 'JPY', CN: 'CNY', PK: 'PKR', BD: 'BDT', NP: 'NPR', LK: 'LKR', MY: 'MYR', ID: 'IDR', PH: 'PHP', TH: 'THB', VN: 'VND', KR: 'KRW', CH: 'CHF', SE: 'SEK', NO: 'NOK', DK: 'DKK', PL: 'PLN', CZ: 'CZK', TR: 'TRY', RU: 'RUB', UA: 'UAH', BR: 'BRL', MX: 'MXN', AR: 'ARS', ZA: 'ZAR', NG: 'NGN', KE: 'KES', EG: 'EGP', GH: 'GHS', IL: 'ILS', DE: 'EUR', FR: 'EUR', ES: 'EUR', IT: 'EUR', NL: 'EUR', BE: 'EUR', AT: 'EUR', IE: 'EUR', PT: 'EUR', GR: 'EUR', FI: 'EUR' };

// The time zone says where the computer is; the language region is the fallback,
// because many people everywhere keep their browser in American English.
export function homeCurrency({ timeZone = '', languages = [] } = {}) {
  const byZone = Object.keys(ZONES).find(code => ZONES[code].includes(timeZone));
  if (byZone) return byZone;
  for (const tag of languages) { const region = /-([A-Z]{2})\b/.exec(tag)?.[1]; if (REGIONS[region]) return REGIONS[region]; }
  return 'USD';
}
export const here = () => {
  try { return { timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone, languages: [...(globalThis.navigator?.languages || [])] }; }
  catch { return {}; }
};
