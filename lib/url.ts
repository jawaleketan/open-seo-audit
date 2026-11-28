import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

const ALLOWED_PROTOCOLS = new Set(["http:", "https:"]);

const PRIVATE_ADDRESS = "That address is on a private network, so it cannot be audited.";

/**
 * Accepts a bare domain or a full URL and returns it ready to fetch. Refuses
 * anything outside http(s) and anything that points back at the server's own
 * network, including a public name that only resolves to a private address.
 *
 * Called for the first URL and again for every redirect hop, so a public page
 * cannot bounce the fetcher into a private address. Resolution and connection
 * are separate steps, so a name that changes its answer between them is a
 * residual DNS rebinding risk; pinning the address would break TLS.
 */
export async function toFetchableUrl(input: string): Promise<URL> {
  const trimmed = input.trim();
  if (!trimmed) throw new Error("Add a page URL to audit.");

  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(withScheme);
  } catch {
    throw new Error("That does not look like a URL. Try example.com or https://example.com/page.");
  }

  if (!ALLOWED_PROTOCOLS.has(parsed.protocol)) {
    throw new Error("Only http and https pages can be audited.");
  }

  parsed.hash = "";

  const host = hostOf(parsed);
  if (isIP(host)) {
    if (isBlockedAddress(host)) throw new Error(PRIVATE_ADDRESS);
    return parsed;
  }

  // A single label is localhost, a bare machine name, or a typo.
  if (!host.includes(".")) throw new Error(PRIVATE_ADDRESS);

  let addresses: { address: string }[];
  try {
    addresses = await lookup(host, { all: true, verbatim: true });
  } catch {
    throw new Error("That host name could not be found.");
  }

  if (addresses.some((entry) => isBlockedAddress(entry.address))) {
    throw new Error(PRIVATE_ADDRESS);
  }

  return parsed;
}

/** Strips the brackets from an IPv6 literal so the range checks match. */
function hostOf(url: URL): string {
  const host = url.hostname.toLowerCase();
  return host.startsWith("[") ? host.slice(1, -1) : host;
}

export function originOf(url: string): string {
  return new URL(url).origin;
}

/** True for loopback, private, link local, carrier grade NAT, multicast and reserved space. */
function isBlockedAddress(address: string): boolean {
  const v4 = ipv4Parts(address);
  if (v4) return isBlockedV4(v4);
  return isBlockedV6(address.toLowerCase());
}

function isBlockedV6(address: string): boolean {
  // IPv4 mapped, dotted or as two hex groups.
  const dotted = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
  if (dotted) return isBlockedAddress(dotted[1]);

  const hex = address.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
  if (hex) {
    const high = parseInt(hex[1], 16);
    const low = parseInt(hex[2], 16);
    return isBlockedV4([high >> 8, high & 255, low >> 8, low & 255]);
  }

  // Unspecific, loopback, IPv4 compatible and the rest of the low range.
  if (address.startsWith("::")) return true;
  if (/^f[cd][0-9a-f]{2}:/.test(address)) return true; // unique local
  if (/^fe[89ab][0-9a-f]:/.test(address)) return true; // link local
  if (/^ff[0-9a-f]{2}:/.test(address)) return true; // multicast
  return false;
}

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  if (!parts.every((part) => /^\d{1,3}$/.test(part))) return null;
  const numbers = parts.map(Number);
  return numbers.every((part) => part >= 0 && part <= 255) ? numbers : null;
}

function isBlockedV4([a, b]: number[]): boolean {
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier grade NAT
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  return a >= 224; // multicast and reserved
}
