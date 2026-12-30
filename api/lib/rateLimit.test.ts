import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { slidingWindowAllow, getClientIp, resetSlidingBucketsForTests } from './rateLimit';

describe('slidingWindowAllow', () => {
    beforeEach(() => {
        resetSlidingBucketsForTests();
        vi.useFakeTimers();
    });
    afterEach(() => {
        vi.useRealTimers();
    });

    it('allows requests under the limit', () => {
        expect(slidingWindowAllow('a', 3, 1000)).toBe(true);
        expect(slidingWindowAllow('a', 3, 1000)).toBe(true);
        expect(slidingWindowAllow('a', 3, 1000)).toBe(true);
    });

    it('blocks when limit exceeded in window', () => {
        expect(slidingWindowAllow('b', 2, 1000)).toBe(true);
        expect(slidingWindowAllow('b', 2, 1000)).toBe(true);
        expect(slidingWindowAllow('b', 2, 1000)).toBe(false);
    });

    it('resets after window passes', () => {
        expect(slidingWindowAllow('c', 1, 500)).toBe(true);
        expect(slidingWindowAllow('c', 1, 500)).toBe(false);
        vi.advanceTimersByTime(501);
        expect(slidingWindowAllow('c', 1, 500)).toBe(true);
    });

    it('uses separate keys', () => {
        expect(slidingWindowAllow('ip1', 1, 1000)).toBe(true);
        expect(slidingWindowAllow('ip2', 1, 1000)).toBe(true);
    });
});

describe('getClientIp', () => {
    it('parses x-forwarded-for', () => {
        expect(
            getClientIp({
                headers: { 'x-forwarded-for': '203.0.113.1, 10.0.0.1' },
                socket: {},
            })
        ).toBe('203.0.113.1');
    });

    it('falls back to socket remoteAddress', () => {
        expect(
            getClientIp({
                headers: {},
                socket: { remoteAddress: '::1' },
            })
        ).toBe('::1');
    });

    it('prefers x-real-ip over x-vercel-forwarded-for, x-forwarded-for, and socket', () => {
        expect(
            getClientIp({
                headers: {
                    'x-real-ip': '203.0.113.10',
                    'x-vercel-forwarded-for': '198.51.100.2',
                    'x-forwarded-for': '198.51.100.99, 203.0.113.10',
                },
                socket: { remoteAddress: '10.0.0.5' },
            })
        ).toBe('203.0.113.10');
    });

    it('prefers x-vercel-forwarded-for over x-forwarded-for', () => {
        expect(
            getClientIp({
                headers: {
                    'x-vercel-forwarded-for': '203.0.113.20',
                    'x-forwarded-for': '198.51.100.99, 10.0.0.1',
                },
                socket: { remoteAddress: '10.0.0.5' },
            })
        ).toBe('203.0.113.20');
    });

    it('uses the rightmost non-private hop of x-forwarded-for to ignore spoofed leftmost entries', () => {
        expect(
            getClientIp({
                headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.10' },
                socket: {},
            })
        ).toBe('203.0.113.10');

        expect(
            getClientIp({
                headers: { 'x-forwarded-for': '198.51.100.1, 203.0.113.10, 10.0.0.1, 192.168.1.5' },
                socket: {},
            })
        ).toBe('203.0.113.10');
    });

    it('skips private IPv4 and IPv6 hops and falls back to socket remoteAddress', () => {
        expect(
            getClientIp({
                headers: {
                    'x-forwarded-for': '127.0.0.1, 172.16.0.2, 169.254.1.1, 100.64.0.1, ::1, fc00::1, fe80::1, ::ffff:10.0.0.1',
                },
                socket: { remoteAddress: '203.0.113.55' },
            })
        ).toBe('203.0.113.55');
    });

    it('handles array headers, mixed-case header names, and missing socket address', () => {
        expect(
            getClientIp({
                headers: {
                    'X-Forwarded-For': ['198.51.100.1', '203.0.113.42, 10.0.0.2'],
                },
                socket: {},
            })
        ).toBe('203.0.113.42');

        expect(getClientIp({ headers: {}, socket: {} })).toBe('unknown');
    });
});
