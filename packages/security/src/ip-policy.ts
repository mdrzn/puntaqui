import { isIP } from 'node:net';

export type IpPolicyReason =
  | 'invalid_address'
  | 'private'
  | 'loopback'
  | 'link_local'
  | 'multicast'
  | 'documentation'
  | 'reserved';

export type IpPolicyResult =
  | { public: true; address: string; family: 4 | 6 }
  | { public: false; address: string; family: 4 | 6 | null; reason: IpPolicyReason };

interface Cidr4 {
  network: number;
  prefix: number;
  reason: Exclude<IpPolicyReason, 'invalid_address'>;
}

function ipv4Number(address: string): number | null {
  const pieces = address.split('.');
  if (pieces.length !== 4) return null;
  const octets = pieces.map(Number);
  if (octets.some((octet) => !Number.isInteger(octet) || octet < 0 || octet > 255)) return null;
  return ((octets[0]! << 24) | (octets[1]! << 16) | (octets[2]! << 8) | octets[3]!) >>> 0;
}

function cidr4(cidr: string, reason: Cidr4['reason']): Cidr4 {
  const [address, rawPrefix] = cidr.split('/');
  return { network: ipv4Number(address!)!, prefix: Number(rawPrefix), reason };
}

// Conservative deny-list based on the IANA IPv4 special-purpose registries.
// A destination must be globally reachable, not merely absent from RFC1918.
const FORBIDDEN_V4: Cidr4[] = [
  cidr4('0.0.0.0/8', 'reserved'),
  cidr4('10.0.0.0/8', 'private'),
  cidr4('100.64.0.0/10', 'private'),
  cidr4('127.0.0.0/8', 'loopback'),
  cidr4('169.254.0.0/16', 'link_local'),
  cidr4('172.16.0.0/12', 'private'),
  cidr4('192.0.0.0/24', 'reserved'),
  cidr4('192.0.2.0/24', 'documentation'),
  cidr4('192.31.196.0/24', 'reserved'),
  cidr4('192.52.193.0/24', 'reserved'),
  cidr4('192.88.99.0/24', 'reserved'),
  cidr4('192.168.0.0/16', 'private'),
  cidr4('192.175.48.0/24', 'reserved'),
  cidr4('198.18.0.0/15', 'reserved'),
  cidr4('198.51.100.0/24', 'documentation'),
  cidr4('203.0.113.0/24', 'documentation'),
  cidr4('224.0.0.0/4', 'multicast'),
  cidr4('240.0.0.0/4', 'reserved'),
];

function inCidr4(value: number, range: Cidr4): boolean {
  const mask = range.prefix === 0 ? 0 : (0xffffffff << (32 - range.prefix)) >>> 0;
  return (value & mask) >>> 0 === (range.network & mask) >>> 0;
}

function expandIpv6(address: string): bigint | null {
  let input = address.toLowerCase();
  if (input.startsWith('[') && input.endsWith(']')) input = input.slice(1, -1);
  if (input.includes('%')) return null; // zone identifiers are local-scope routing hints

  const dottedIndex = input.lastIndexOf(':');
  if (input.includes('.')) {
    if (dottedIndex < 0) return null;
    const v4 = ipv4Number(input.slice(dottedIndex + 1));
    if (v4 === null) return null;
    input = `${input.slice(0, dottedIndex)}:${(v4 >>> 16).toString(16)}:${(v4 & 0xffff).toString(16)}`;
  }

  const halves = input.split('::');
  if (halves.length > 2) return null;
  const left = halves[0] === '' ? [] : halves[0]!.split(':');
  const right = halves.length === 1 || halves[1] === '' ? [] : halves[1]!.split(':');
  const missing = 8 - left.length - right.length;
  if ((halves.length === 1 && missing !== 0) || (halves.length === 2 && missing < 1)) return null;
  const groups = [...left, ...Array.from({ length: missing }, () => '0'), ...right];
  if (groups.length !== 8 || groups.some((group) => !/^[0-9a-f]{1,4}$/.test(group))) return null;
  return groups.reduce((value, group) => (value << 16n) | BigInt(`0x${group}`), 0n);
}

interface Cidr6 {
  network: bigint;
  prefix: number;
  reason: Exclude<IpPolicyReason, 'invalid_address'>;
}

function cidr6(cidr: string, reason: Cidr6['reason']): Cidr6 {
  const [address, rawPrefix] = cidr.split('/');
  return { network: expandIpv6(address!)!, prefix: Number(rawPrefix), reason };
}

const ALLOWED_V6_GLOBAL = cidr6('2000::/3', 'reserved');
const FORBIDDEN_V6: Cidr6[] = [
  cidr6('2001::/23', 'reserved'),
  cidr6('2001:db8::/32', 'documentation'),
  cidr6('2002::/16', 'reserved'),
  cidr6('3fff::/20', 'documentation'),
];

function inCidr6(value: bigint, range: Cidr6): boolean {
  return value >> BigInt(128 - range.prefix) === range.network >> BigInt(128 - range.prefix);
}

/** Stable binary identity for comparing differently formatted socket/DNS IPs. */
export function canonicalIpAddress(address: string): string | null {
  const family = isIP(address);
  if (family === 4) return `4:${ipv4Number(address)!.toString(16).padStart(8, '0')}`;
  if (family !== 6) return null;
  const value = expandIpv6(address)!;
  if (value >> 32n === 0xffffn) {
    return `4:${Number(value & 0xffffffffn)
      .toString(16)
      .padStart(8, '0')}`;
  }
  return `6:${value.toString(16).padStart(32, '0')}`;
}

export function checkPublicIp(address: string): IpPolicyResult {
  const family = isIP(address);
  if (family === 4) {
    const value = ipv4Number(address)!;
    const forbidden = FORBIDDEN_V4.find((range) => inCidr4(value, range));
    return forbidden === undefined
      ? { public: true, address, family: 4 }
      : { public: false, address, family: 4, reason: forbidden.reason };
  }
  if (family !== 6) {
    return { public: false, address, family: null, reason: 'invalid_address' };
  }

  const value = expandIpv6(address)!;
  // IPv4-mapped IPv6 must inherit the embedded IPv4 decision.
  if (value >> 32n === 0xffffn) {
    const v4 = Number(value & 0xffffffffn);
    const dotted = `${v4 >>> 24}.${(v4 >>> 16) & 255}.${(v4 >>> 8) & 255}.${v4 & 255}`;
    const mapped = checkPublicIp(dotted);
    return mapped.public
      ? { public: true, address, family: 6 }
      : { public: false, address, family: 6, reason: mapped.reason };
  }
  if (!inCidr6(value, ALLOWED_V6_GLOBAL)) {
    const reason: Cidr6['reason'] =
      value === 1n
        ? 'loopback'
        : value >> 120n === 0xffn
          ? 'multicast'
          : value >> 118n === 0x3fan
            ? 'link_local'
            : value >> 121n === 0x7en
              ? 'private'
              : 'reserved';
    return { public: false, address, family: 6, reason };
  }
  const forbidden = FORBIDDEN_V6.find((range) => inCidr6(value, range));
  return forbidden === undefined
    ? { public: true, address, family: 6 }
    : { public: false, address, family: 6, reason: forbidden.reason };
}
