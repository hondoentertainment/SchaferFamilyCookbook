import type { VercelRequest } from '@vercel/node';

export function createMockRes() {
    const headers: Record<string, string | number | string[]> = {};
    let statusCode = 0;
    let body: unknown;
    const res = {
        headers,
        get statusCode() {
            return statusCode;
        },
        get body() {
            return body;
        },
        setHeader(name: string, value: string | number | string[]) {
            headers[name.toLowerCase()] = value;
            return res;
        },
        getHeader(name: string) {
            return headers[name.toLowerCase()];
        },
        status(code: number) {
            statusCode = code;
            return res;
        },
        send(payload: unknown) {
            body = payload;
            return res;
        },
        json(payload: unknown) {
            body = payload;
            return res;
        },
        end(payload?: unknown) {
            if (payload !== undefined) body = payload;
            return res;
        },
    };
    return res;
}

export function mockReq(
    partial: Partial<VercelRequest> & { headers?: Record<string, string | undefined> }
): VercelRequest {
    return {
        method: 'GET',
        query: {},
        body: undefined,
        ...partial,
        headers: partial.headers ?? {},
    } as VercelRequest;
}

let ipCounter = 1;

export function nextIp(): string {
    ipCounter += 1;
    return `203.0.113.${ipCounter}`;
}
