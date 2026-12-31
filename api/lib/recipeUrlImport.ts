import { lookup } from 'node:dns/promises';
import net from 'node:net';

export const MAX_REDIRECTS = 3;
export const FETCH_TIMEOUT_MS = 10_000;
export const MAX_RESPONSE_BYTES = 2 * 1024 * 1024; // 2 MB
export const MAX_FALLBACK_TEXT_CHARS = 50_000;

export type ExtractedRecipe = {
    title: string;
    category: string;
    ingredients: string[];
    instructions: string[];
    prepTime?: string;
    cookTime?: string;
    calories?: number;
    servings?: string | number;
};

/** Thrown when a URL fails validation or SSRF checks (HTTP 400). */
export class UrlImportValidationError extends Error {
    readonly statusCode = 400;
    constructor(message: string) {
        super(message);
        this.name = 'UrlImportValidationError';
    }
}

/** Thrown when fetching or reading the remote page fails (HTTP 422). */
export class UrlImportFetchError extends Error {
    readonly statusCode = 422;
    constructor(message: string) {
        super(message);
        this.name = 'UrlImportFetchError';
    }
}

const BLOCKED_HOSTNAMES = new Set([
    'localhost',
    'localhost.localdomain',
    'metadata.google.internal',
    'metadata',
    'instance-data',
]);

const BLOCKED_HOSTNAME_SUFFIXES = ['.localhost', '.local', '.internal'];

function ipv4ToInt(ip: string): number | null {
    const parts = ip.split('.');
    if (parts.length !== 4) return null;
    let value = 0;
    for (const part of parts) {
        if (!/^\d{1,3}$/.test(part)) return null;
        const octet = Number(part);
        if (octet < 0 || octet > 255) return null;
        value = (value << 8) | octet;
    }
    return value >>> 0;
}

function isBlockedIpv4Int(ipInt: number): boolean {
    const a = (ipInt >>> 24) & 0xff;
    const b = (ipInt >>> 16) & 0xff;
    const c = (ipInt >>> 8) & 0xff;

    if (a === 0) return true; // 0.0.0.0/8 ("this" network)
    if (a === 10) return true; // 10.0.0.0/8 (RFC 1918)
    if (a === 100 && b >= 64 && b <= 127) return true; // 100.64.0.0/10 (CGNAT)
    if (a === 127) return true; // 127.0.0.0/8 (loopback)
    if (a === 169 && b === 254) return true; // 169.254.0.0/16 (link-local + cloud metadata)
    if (a === 172 && b >= 16 && b <= 31) return true; // 172.16.0.0/12 (RFC 1918)
    if (a === 192 && b === 0 && c === 0) return true; // 192.0.0.0/24 (IETF protocol)
    if (a === 192 && b === 0 && c === 2) return true; // 192.0.2.0/24 (TEST-NET-1)
    if (a === 192 && b === 168) return true; // 192.168.0.0/16 (RFC 1918)
    if (a === 198 && (b === 18 || b === 19)) return true; // 198.18.0.0/15 (benchmarking)
    if (a >= 224) return true; // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved/broadcast
    return false;
}

function expandIpv6(ip: string): number[] | null {
    // Strip zone ID if present (e.g. fe80::1%eth0)
    const clean = ip.split('%')[0].toLowerCase();
    let working = clean;

    // Handle embedded IPv4 dotted quad at the end (e.g. ::ffff:127.0.0.1)
    const lastColon = working.lastIndexOf(':');
    if (lastColon !== -1 && working.slice(lastColon + 1).includes('.')) {
        const ipv4Int = ipv4ToInt(working.slice(lastColon + 1));
        if (ipv4Int === null) return null;
        const hi = ((ipv4Int >>> 16) & 0xffff).toString(16);
        const lo = (ipv4Int & 0xffff).toString(16);
        working = `${working.slice(0, lastColon + 1)}${hi}:${lo}`;
    }

    const halves = working.split('::');
    if (halves.length > 2) return null;

    const left = halves[0] ? halves[0].split(':') : [];
    const right = halves.length === 2 && halves[1] ? halves[1].split(':') : [];

    if (halves.length === 1 && left.length !== 8) return null;
    if (halves.length === 2 && left.length + right.length >= 8) return null;

    const missing = halves.length === 2 ? 8 - (left.length + right.length) : 0;
    const groups = [...left, ...Array<string>(missing).fill('0'), ...right];
    if (groups.length !== 8) return null;

    const parsed: number[] = [];
    for (const g of groups) {
        if (!/^[0-9a-f]{1,4}$/.test(g)) return null;
        parsed.push(parseInt(g, 16));
    }
    return parsed;
}

export function isBlockedIp(ip: string): boolean {
    const trimmed = ip.trim().replace(/^\[|\]$/g, '');
    const version = net.isIP(trimmed);
    if (version === 4) {
        const ipInt = ipv4ToInt(trimmed);
        return ipInt === null ? true : isBlockedIpv4Int(ipInt);
    }
    if (version === 6) {
        const groups = expandIpv6(trimmed);
        if (!groups) return true;

        // Unspecified ::
        if (groups.every(g => g === 0)) return true;
        // Loopback ::1
        if (groups.slice(0, 7).every(g => g === 0) && groups[7] === 1) return true;
        // IPv4-mapped ::ffff:0:0/96
        if (
            groups[0] === 0 &&
            groups[1] === 0 &&
            groups[2] === 0 &&
            groups[3] === 0 &&
            groups[4] === 0 &&
            groups[5] === 0xffff
        ) {
            const embeddedIpv4 = ((groups[6] << 16) | groups[7]) >>> 0;
            return isBlockedIpv4Int(embeddedIpv4);
        }
        // IPv4-compatible ::0:0/96 (deprecated, treat as private/unsafe)
        if (groups.slice(0, 6).every(g => g === 0)) return true;
        // Unique-local fc00::/7 (fc00 - fdff)
        if ((groups[0] & 0xfe00) === 0xfc00) return true;
        // Link-local fe80::/10 (fe80 - febf)
        if ((groups[0] & 0xffc0) === 0xfe80) return true;
        // Multicast ff00::/8
        if ((groups[0] & 0xff00) === 0xff00) return true;
        // Discard-only 100::/64
        if (groups[0] === 0x0100 && groups[1] === 0 && groups[2] === 0 && groups[3] === 0) return true;
        // Documentation 2001:db8::/32
        if (groups[0] === 0x2001 && groups[1] === 0x0db8) return true;

        return false;
    }
    return true;
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
    let parsed: URL;
    try {
        parsed = new URL(rawUrl.trim());
    } catch {
        throw new UrlImportValidationError('Please enter a valid web address starting with http:// or https://.');
    }

    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        throw new UrlImportValidationError('Only http:// and https:// URLs are supported.');
    }

    if (parsed.username || parsed.password) {
        throw new UrlImportValidationError('URLs with embedded credentials are not allowed.');
    }

    const rawHost = parsed.hostname.toLowerCase();
    const host = rawHost.replace(/^\[|\]$/g, '');
    if (!host) {
        throw new UrlImportValidationError('URL must include a valid hostname.');
    }

    if (
        BLOCKED_HOSTNAMES.has(host) ||
        BLOCKED_HOSTNAME_SUFFIXES.some(suffix => host.endsWith(suffix))
    ) {
        throw new UrlImportValidationError('Local and internal network addresses cannot be imported.');
    }

    if (net.isIP(host) !== 0) {
        if (isBlockedIp(host)) {
            throw new UrlImportValidationError('Private, loopback, link-local, and metadata IP addresses are not allowed.');
        }
        return parsed;
    }

    let records: Array<{ address: string; family: number }>;
    try {
        records = await lookup(host, { all: true, verbatim: true });
    } catch {
        throw new UrlImportValidationError(`Could not resolve hostname "${host}". Check the URL and try again.`);
    }

    if (!records || records.length === 0) {
        throw new UrlImportValidationError(`Could not resolve hostname "${host}". Check the URL and try again.`);
    }

    for (const record of records) {
        if (isBlockedIp(record.address)) {
            throw new UrlImportValidationError('This URL resolves to a private or restricted network address.');
        }
    }

    return parsed;
}

async function readResponseWithLimit(response: Response, maxBytes: number): Promise<string> {
    const contentLengthHeader = response.headers.get('content-length');
    if (contentLengthHeader) {
        const declaredLength = Number(contentLengthHeader);
        if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
            throw new UrlImportValidationError('Page is too large to import (exceeds 2 MB limit).');
        }
    }

    if (!response.body || typeof response.body.getReader !== 'function') {
        const text = await response.text();
        if (Buffer.byteLength(text, 'utf8') > maxBytes) {
            throw new UrlImportValidationError('Page is too large to import (exceeds 2 MB limit).');
        }
        return text;
    }

    const reader = response.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    try {
        while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!value) continue;
            totalBytes += value.byteLength;
            if (totalBytes > maxBytes) {
                await reader.cancel();
                throw new UrlImportValidationError('Page is too large to import (exceeds 2 MB limit).');
            }
            chunks.push(value);
        }
    } finally {
        reader.releaseLock();
    }

    const merged = new Uint8Array(totalBytes);
    let offset = 0;
    for (const chunk of chunks) {
        merged.set(chunk, offset);
        offset += chunk.byteLength;
    }
    return new TextDecoder('utf-8', { fatal: false }).decode(merged);
}

const REDIRECT_STATUSES = new Set([301, 302, 303, 307, 308]);

export async function fetchRecipeHtml(rawUrl: string): Promise<string> {
    let currentUrl = await validatePublicUrl(rawUrl);

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);

    try {
        for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
            let response: Response;
            try {
                response = await fetch(currentUrl.toString(), {
                    method: 'GET',
                    redirect: 'manual',
                    signal: controller.signal,
                    headers: {
                        'User-Agent': 'Mozilla/5.0 (compatible; SchaferFamilyCookbook/1.0; +https://schaferfamilycookbook.com)',
                        Accept: 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                        'Accept-Language': 'en-US,en;q=0.9',
                    },
                });
            } catch (err: unknown) {
                if (err instanceof Error && err.name === 'AbortError') {
                    throw new UrlImportFetchError('The website took too long to respond (timed out after 10 seconds). Try pasting the recipe text manually instead.');
                }
                throw new UrlImportFetchError('Could not connect to that website. Try pasting the recipe text manually instead.');
            }

            if (REDIRECT_STATUSES.has(response.status)) {
                if (hop === MAX_REDIRECTS) {
                    throw new UrlImportValidationError('Too many redirects while fetching this URL.');
                }
                const location = response.headers.get('location');
                if (!location) {
                    throw new UrlImportFetchError('The website returned an invalid redirect.');
                }
                let nextUrl: URL;
                try {
                    nextUrl = new URL(location, currentUrl);
                } catch {
                    throw new UrlImportValidationError('The website redirected to an invalid URL.');
                }
                currentUrl = await validatePublicUrl(nextUrl.toString());
                continue;
            }

            if (!response.ok) {
                if (response.status === 401 || response.status === 403) {
                    throw new UrlImportFetchError(
                        `This website blocked automated access (HTTP ${response.status}). Try copying and pasting the recipe text manually instead.`
                    );
                }
                if (response.status === 404) {
                    throw new UrlImportFetchError('That recipe page could not be found (HTTP 404). Check the link and try again.');
                }
                throw new UrlImportFetchError(
                    `Could not load that webpage (HTTP ${response.status}). Try pasting the recipe text manually instead.`
                );
            }

            const contentType = (response.headers.get('content-type') || '').toLowerCase();
            if (
                contentType &&
                !contentType.includes('text/html') &&
                !contentType.includes('application/xhtml+xml') &&
                !contentType.includes('text/plain') &&
                !contentType.includes('application/ld+json')
            ) {
                throw new UrlImportValidationError('That URL does not point to a readable web page.');
            }

            return await readResponseWithLimit(response, MAX_RESPONSE_BYTES);
        }

        throw new UrlImportValidationError('Too many redirects while fetching this URL.');
    } finally {
        clearTimeout(timeoutId);
    }
}

const NAMED_HTML_ENTITIES: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
    ndash: '–',
    mdash: '—',
    frac12: '½',
    frac14: '¼',
    frac34: '¾',
    deg: '°',
    rsquo: '’',
    lsquo: '‘',
    rdquo: '”',
    ldquo: '“',
    hellip: '…',
};

export function decodeHtmlEntities(input: string): string {
    return input
        .replace(/&#x([0-9a-fA-F]+);/g, (_, hex: string) => {
            const code = parseInt(hex, 16);
            return Number.isFinite(code) ? String.fromCodePoint(code) : _;
        })
        .replace(/&#(\d+);/g, (_, dec: string) => {
            const code = parseInt(dec, 10);
            return Number.isFinite(code) ? String.fromCodePoint(code) : _;
        })
        .replace(/&([a-zA-Z0-9]+);/g, (match, name: string) => NAMED_HTML_ENTITIES[name.toLowerCase()] ?? match);
}

function cleanText(value: string): string {
    const withoutTags = value.replace(/<[^>]+>/g, ' ');
    return decodeHtmlEntities(withoutTags).replace(/\s+/g, ' ').trim();
}

export function formatIsoDuration(raw: unknown): string | undefined {
    if (typeof raw !== 'string') return undefined;
    const trimmed = raw.trim();
    if (!trimmed) return undefined;

    const isoMatch = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/i.exec(trimmed);
    if (!isoMatch) {
        return cleanText(trimmed) || undefined;
    }

    const days = isoMatch[1] ? parseInt(isoMatch[1], 10) : 0;
    const hours = (isoMatch[2] ? parseInt(isoMatch[2], 10) : 0) + days * 24;
    const minutes = isoMatch[3] ? parseInt(isoMatch[3], 10) : 0;
    const seconds = isoMatch[4] ? parseInt(isoMatch[4], 10) : 0;

    const totalMinutes = hours * 60 + minutes + (seconds >= 30 ? 1 : 0);
    if (totalMinutes === 0) {
        if (seconds > 0) return `${seconds} sec`;
        return undefined;
    }

    const displayHours = Math.floor(totalMinutes / 60);
    const displayMinutes = totalMinutes % 60;

    if (displayHours > 0 && displayMinutes > 0) {
        return `${displayHours} hr ${displayMinutes} min`;
    }
    if (displayHours > 0) {
        return `${displayHours} hr`;
    }
    return `${displayMinutes} min`;
}

function mapCategory(rawCategory: unknown): string {
    const candidates: string[] = [];
    if (typeof rawCategory === 'string') {
        candidates.push(...rawCategory.split(/[,/]/));
    } else if (Array.isArray(rawCategory)) {
        for (const item of rawCategory) {
            if (typeof item === 'string') {
                candidates.push(...item.split(/[,/]/));
            }
        }
    }

    for (const candidate of candidates) {
        const key = candidate.trim().toLowerCase();
        if (!key) continue;
        if (key.includes('breakfast') || key.includes('brunch')) return 'Breakfast';
        if (key.includes('dessert') || key.includes('sweet') || key.includes('cake') || key.includes('cookie') || key.includes('pie') || key.includes('pastry')) return 'Dessert';
        if (key.includes('bread') || key.includes('roll') || key.includes('muffin') || key.includes('biscuit')) return 'Bread';
        if (key.includes('dip') || key.includes('sauce') || key.includes('dressing') || key.includes('gravy') || key.includes('condiment') || key.includes('salsa')) return 'Dip/Sauce';
        if (key.includes('appetizer') || key.includes('appetiser') || key.includes('starter')) return 'Appetizer';
        if (key.includes('snack')) return 'Snack';
        if (key.includes('side') || key.includes('salad')) return 'Side';
        if (key.includes('main') || key.includes('dinner') || key.includes('entree') || key.includes('entrée') || key.includes('lunch') || key.includes('soup') || key.includes('pasta')) return 'Main';
    }

    return 'Main';
}

function parseCalories(nutrition: unknown): number | undefined {
    if (!nutrition || typeof nutrition !== 'object') return undefined;
    const rawCalories = (nutrition as Record<string, unknown>).calories;
    if (typeof rawCalories === 'number' && Number.isFinite(rawCalories) && rawCalories > 0) {
        return Math.round(rawCalories);
    }
    if (typeof rawCalories === 'string') {
        const match = /(\d+(?:\.\d+)?)/.exec(rawCalories);
        if (match) {
            const parsed = Math.round(parseFloat(match[1]));
            if (parsed > 0) return parsed;
        }
    }
    return undefined;
}

function parseServings(rawYield: unknown): string | number | undefined {
    if (typeof rawYield === 'number' && Number.isFinite(rawYield) && rawYield > 0) {
        return rawYield;
    }
    if (typeof rawYield === 'string') {
        const cleaned = cleanText(rawYield);
        return cleaned || undefined;
    }
    if (Array.isArray(rawYield)) {
        const strings = rawYield
            .map(v => (typeof v === 'number' ? String(v) : typeof v === 'string' ? cleanText(v) : ''))
            .filter(Boolean);
        if (strings.length === 0) return undefined;
        // Prefer a descriptive yield like "4 servings" over bare "4"
        const descriptive = strings.find(s => /[a-zA-Z]/.test(s));
        return descriptive ?? strings[0];
    }
    return undefined;
}

function parseIngredients(raw: unknown): string[] {
    if (typeof raw === 'string') {
        return raw
            .split(/\r?\n/)
            .map(cleanText)
            .filter(Boolean);
    }
    if (Array.isArray(raw)) {
        return raw
            .filter((item): item is string => typeof item === 'string')
            .map(cleanText)
            .filter(Boolean);
    }
    return [];
}

function parseInstructions(raw: unknown): string[] {
    const steps: string[] = [];

    const collect = (node: unknown): void => {
        if (!node) return;
        if (typeof node === 'string') {
            const parts = node
                .replace(/<\/(?:p|div|li|br)\s*>/gi, '\n')
                .replace(/<br\s*\/?>/gi, '\n')
                .split(/\r?\n/)
                .map(cleanText)
                .filter(Boolean);
            steps.push(...parts);
            return;
        }
        if (Array.isArray(node)) {
            for (const item of node) {
                collect(item);
            }
            return;
        }
        if (typeof node === 'object') {
            const obj = node as Record<string, unknown>;
            if (Array.isArray(obj.itemListElement) || typeof obj.itemListElement === 'object' || typeof obj.itemListElement === 'string') {
                collect(obj.itemListElement);
                return;
            }
            if (typeof obj.text === 'string') {
                collect(obj.text);
                return;
            }
            if (typeof obj.name === 'string') {
                collect(obj.name);
            }
        }
    };

    collect(raw);
    return steps;
}

function isRecipeType(typeField: unknown): boolean {
    const matches = (t: unknown): boolean => {
        if (typeof t !== 'string') return false;
        const normalized = t.trim().toLowerCase();
        return normalized === 'recipe' || normalized.endsWith('/recipe') || normalized.endsWith(':recipe');
    };
    if (Array.isArray(typeField)) {
        return typeField.some(matches);
    }
    return matches(typeField);
}

function findRecipeNode(node: unknown): Record<string, unknown> | null {
    if (!node || typeof node !== 'object') return null;

    if (Array.isArray(node)) {
        for (const item of node) {
            const found = findRecipeNode(item);
            if (found) return found;
        }
        return null;
    }

    const record = node as Record<string, unknown>;
    if (isRecipeType(record['@type'])) {
        return record;
    }

    if (record['@graph']) {
        const found = findRecipeNode(record['@graph']);
        if (found) return found;
    }

    if (record.mainEntity) {
        const found = findRecipeNode(record.mainEntity);
        if (found) return found;
    }

    return null;
}

const JSON_LD_SCRIPT_REGEX = /<script\b[^>]*\btype\s*=\s*["']application\/ld\+json(?:\s*;[^"']*)?["'][^>]*>([\s\S]*?)<\/script>/gi;

export function extractRecipeFromJsonLd(html: string): ExtractedRecipe | null {
    JSON_LD_SCRIPT_REGEX.lastIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = JSON_LD_SCRIPT_REGEX.exec(html)) !== null) {
        const rawBlock = match[1]
            .replace(/^\s*<!--/, '')
            .replace(/-->\s*$/, '')
            .replace(/^\s*<!\[CDATA\[/, '')
            .replace(/\]\]>\s*$/, '')
            .trim();

        if (!rawBlock) continue;

        let parsed: unknown;
        try {
            parsed = JSON.parse(rawBlock);
        } catch {
            continue;
        }

        const recipeNode = findRecipeNode(parsed);
        if (!recipeNode) continue;

        const title = typeof recipeNode.name === 'string' ? cleanText(recipeNode.name) : '';
        const ingredients = parseIngredients(recipeNode.recipeIngredient ?? recipeNode.ingredients);
        const instructions = parseInstructions(recipeNode.recipeInstructions);

        if (!title || (ingredients.length === 0 && instructions.length === 0)) {
            continue;
        }

        const prepTime = formatIsoDuration(recipeNode.prepTime);
        const cookTime = formatIsoDuration(recipeNode.cookTime) ?? (!prepTime ? formatIsoDuration(recipeNode.totalTime) : undefined);
        const calories = parseCalories(recipeNode.nutrition);
        const servings = parseServings(recipeNode.recipeYield);

        const extracted: ExtractedRecipe = {
            title,
            category: mapCategory(recipeNode.recipeCategory),
            ingredients,
            instructions,
        };

        if (prepTime) extracted.prepTime = prepTime;
        if (cookTime) extracted.cookTime = cookTime;
        if (calories !== undefined) extracted.calories = calories;
        if (servings !== undefined) extracted.servings = servings;

        return extracted;
    }

    return null;
}

export function extractReadableText(html: string, maxChars: number = MAX_FALLBACK_TEXT_CHARS): string {
    const stripped = html
        .replace(/<!--[\s\S]*?-->/g, ' ')
        .replace(/<(script|style|noscript|svg|nav|header|footer|aside|iframe|form)\b[^>]*>[\s\S]*?<\/\1>/gi, ' ')
        .replace(/<(?:br|hr)\s*\/?>/gi, '\n')
        .replace(/<\/(?:p|div|li|h[1-6]|tr|section|article)\s*>/gi, '\n')
        .replace(/<[^>]+>/g, ' ');

    const decoded = decodeHtmlEntities(stripped)
        .replace(/[ \t\r\f\v]+/g, ' ')
        .replace(/\n[ \t]+/g, '\n')
        .replace(/\n{3,}/g, '\n\n')
        .trim();

    return decoded.slice(0, maxChars);
}
