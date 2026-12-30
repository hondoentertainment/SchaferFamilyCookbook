import type { VercelRequest, VercelResponse } from '@vercel/node';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { NOTIFY_PUSH_RATE_LIMIT, resetSlidingBucketsForTests } from './lib/rateLimit';

const { notifyAdminMocks } = vi.hoisted(() => {
  const sendEachForMulticast = vi.fn();
  const collectionGet = vi.fn();
  const verifyIdToken = vi.fn();

  const notifyAdminMocks = {
    apps: [] as unknown[],
    sendEachForMulticast,
    collectionGet,
    verifyIdToken,
  };

  return { notifyAdminMocks };
});

vi.mock('firebase-admin', () => ({
  default: {
    get apps(): unknown[] {
      return notifyAdminMocks.apps;
    },
    initializeApp: vi.fn(),
    credential: { cert: vi.fn() },
    auth: vi.fn(() => ({
      verifyIdToken: notifyAdminMocks.verifyIdToken,
    })),
    firestore: vi.fn(() => ({
      collection: vi.fn(() => ({
        get: notifyAdminMocks.collectionGet,
      })),
    })),
    messaging: vi.fn(() => ({
      sendEachForMulticast: notifyAdminMocks.sendEachForMulticast,
    })),
  },
}));

function res() {
  return {
    status: vi.fn(function (this: ReturnType<typeof res>) {
      return this;
    }),
    json: vi.fn(),
    setHeader: vi.fn(),
    send: vi.fn(),
  };
}

function postReq(extra: Partial<VercelRequest> = {}): VercelRequest {
  return {
    method: 'POST',
    headers: {},
    body: {},
    ...extra,
  } as unknown as VercelRequest;
}

describe('notify', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    resetSlidingBucketsForTests();
    vi.stubEnv('NOTIFY_SECRET', 'test-notify-secret');
    notifyAdminMocks.apps = [];
    notifyAdminMocks.collectionGet.mockResolvedValue({
      forEach: () => {
        /* empty token list */
      },
    });
    notifyAdminMocks.sendEachForMulticast.mockResolvedValue({
      successCount: 0,
      failureCount: 0,
      responses: [],
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('returns 405 for non-POST', async () => {
    const handler = (await import('./notify')).default;
    const r = res();
    await handler({ method: 'GET' } as unknown as VercelRequest, r as unknown as VercelResponse);
    expect(r.status).toHaveBeenCalledWith(405);
  });

  it('returns 401 when neither Bearer token nor x-notify-secret is provided', async () => {
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({ body: { title: 'Hi' } }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(401);
  });

  it('returns 401 when NOTIFY_SECRET missing and no Bearer token is provided', async () => {
    vi.unstubAllEnvs();
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({ headers: { 'x-notify-secret': 'x' }, body: { title: 'Hi' } }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(401);
  });

  it('returns 401 when x-notify-secret does not match (different length or same length)', async () => {
    const handler = (await import('./notify')).default;
    const r1 = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'wrong' },
        body: { title: 'Hi' },
      }),
      r1 as unknown as VercelResponse
    );
    expect(r1.status).toHaveBeenCalledWith(401);

    const r2 = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secreX' },
        body: { title: 'Hi' },
      }),
      r2 as unknown as VercelResponse
    );
    expect(r2.status).toHaveBeenCalledWith(401);
  });

  it('returns 401 when Authorization header is malformed', async () => {
    notifyAdminMocks.apps = [{}];
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { authorization: 'Basic abc123' },
        body: { title: 'Hi' },
      }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(401);
    expect(notifyAdminMocks.verifyIdToken).not.toHaveBeenCalled();
  });

  it('returns 500 when Bearer token is sent but Firebase Admin is not initialized', async () => {
    notifyAdminMocks.apps = [];
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { authorization: 'Bearer some-id-token' },
        body: { title: 'Hi' },
      }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(500);
    expect(r.json.mock.calls[0][0]?.error).toMatch(/Firebase Admin not initialized/i);
  });

  it('returns 401 when Firebase ID token is invalid, expired, or revoked', async () => {
    notifyAdminMocks.apps = [{}];
    notifyAdminMocks.verifyIdToken.mockRejectedValueOnce(new Error('auth/id-token-expired'));
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { authorization: 'Bearer expired-token' },
        body: { title: 'Hi' },
      }),
      r as unknown as VercelResponse
    );
    expect(notifyAdminMocks.verifyIdToken).toHaveBeenCalledWith('expired-token');
    expect(r.status).toHaveBeenCalledWith(401);
  });

  it('returns 403 when Firebase ID token is valid but lacks admin:true claim', async () => {
    notifyAdminMocks.apps = [{}];
    notifyAdminMocks.verifyIdToken.mockResolvedValueOnce({ uid: 'u-regular', admin: false });
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { authorization: 'Bearer regular-user-token' },
        body: { title: 'Hi' },
      }),
      r as unknown as VercelResponse
    );
    expect(notifyAdminMocks.verifyIdToken).toHaveBeenCalledWith('regular-user-token');
    expect(r.status).toHaveBeenCalledWith(403);
    expect(notifyAdminMocks.sendEachForMulticast).not.toHaveBeenCalled();
  });

  it('authorizes requests with a valid Firebase admin:true ID token (even when NOTIFY_SECRET is unset)', async () => {
    vi.unstubAllEnvs();
    notifyAdminMocks.apps = [{}];
    notifyAdminMocks.verifyIdToken.mockResolvedValueOnce({ uid: 'u-admin', admin: true });
    notifyAdminMocks.collectionGet.mockResolvedValue({
      forEach: (fn: (d: { data: () => { token?: string } }) => void) => {
        fn({ data: () => ({ token: 'tok-1' }) });
      },
    });
    notifyAdminMocks.sendEachForMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true }],
    });

    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { authorization: 'Bearer valid-admin-token' },
        body: { title: 'New Recipe', body: 'Fresh pie!' },
      }),
      r as unknown as VercelResponse
    );
    expect(notifyAdminMocks.verifyIdToken).toHaveBeenCalledWith('valid-admin-token');
    expect(r.status).toHaveBeenCalledWith(200);
    expect(r.json).toHaveBeenCalledWith({ sent: 1, failed: 0 });
  });

  it('returns 429 when IP exceeds notify rate limit after auth', async () => {
    const handler = (await import('./notify')).default;
    const ip = '198.51.100.77';
    const base = postReq({
      headers: {
        'x-notify-secret': 'test-notify-secret',
        'x-forwarded-for': ip,
      },
      body: { title: 'Alert' },
    });

    for (let i = 0; i < NOTIFY_PUSH_RATE_LIMIT.max; i++) {
      const r = res();
      await handler(base, r as unknown as VercelResponse);
      expect(r.status).not.toHaveBeenCalledWith(429);
    }

    const blocked = res();
    await handler(base, blocked as unknown as VercelResponse);
    expect(blocked.status).toHaveBeenCalledWith(429);
    expect(blocked.json).toHaveBeenCalledWith({ error: 'Too many requests' });
  });

  it('returns 400 when title is missing', async () => {
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secret' },
        body: {},
      }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(400);
  });

  it('returns 500 when Firebase Admin is not initialized', async () => {
    notifyAdminMocks.apps = [];
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secret' },
        body: { title: 'Ping' },
      }),
      r as unknown as VercelResponse
    );
    expect(r.status).toHaveBeenCalledWith(500);
    expect(r.json.mock.calls[0][0]?.error).toMatch(/Firebase Admin not initialized/i);
  });

  it('returns sent 0 when no FCM tokens are registered', async () => {
    notifyAdminMocks.apps = [{}];
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secret' },
        body: { title: 'Hello' },
      }),
      r as unknown as VercelResponse
    );
    expect(notifyAdminMocks.sendEachForMulticast).not.toHaveBeenCalled();
    expect(r.status).toHaveBeenCalledWith(200);
    expect(r.json).toHaveBeenCalledWith({ sent: 0, failed: 0 });
  });

  it('fans out multicast when tokens exist', async () => {
    notifyAdminMocks.apps = [{}];
    notifyAdminMocks.collectionGet.mockResolvedValue({
      forEach: (fn: (d: { data: () => { token?: string; userName?: string } }) => void) => {
        fn({ data: () => ({ token: '  tok-a  ' }) });
        fn({ data: () => ({ token: '' }) });
        fn({ data: () => ({ token: 'tok-b' }) });
      },
    });
    notifyAdminMocks.sendEachForMulticast.mockResolvedValue({
      successCount: 2,
      failureCount: 0,
      responses: [{ success: true }, { success: true }],
    });
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secret' },
        body: { title: 'Dinner', body: 'Soup is ready' },
      }),
      r as unknown as VercelResponse
    );
    expect(notifyAdminMocks.sendEachForMulticast).toHaveBeenCalledTimes(1);
    const msg = notifyAdminMocks.sendEachForMulticast.mock.calls[0][0];
    expect(msg.tokens).toEqual(['tok-a', 'tok-b']);
    expect(msg.notification).toEqual({ title: 'Dinner', body: 'Soup is ready' });
    expect(r.status).toHaveBeenCalledWith(200);
    expect(r.json).toHaveBeenCalledWith({ sent: 2, failed: 0 });
  });

  it('filters tokens by userName when provided', async () => {
    notifyAdminMocks.apps = [{}];
    notifyAdminMocks.collectionGet.mockResolvedValue({
      forEach: (fn: (d: { data: () => { token?: string; userName?: string } }) => void) => {
        fn({ data: () => ({ token: 'tok-wren', userName: 'Wren Feyereisen' }) });
        fn({ data: () => ({ token: 'tok-alice', userName: 'Alice' }) });
      },
    });
    notifyAdminMocks.sendEachForMulticast.mockResolvedValue({
      successCount: 1,
      failureCount: 0,
      responses: [{ success: true }],
    });
    const handler = (await import('./notify')).default;
    const r = res();
    await handler(
      postReq({
        headers: { 'x-notify-secret': 'test-notify-secret' },
        body: { title: 'Approved', userName: 'Wren' },
      }),
      r as unknown as VercelResponse
    );
    const msg = notifyAdminMocks.sendEachForMulticast.mock.calls[0][0];
    expect(msg.tokens).toEqual(['tok-wren']);
    expect(r.json).toHaveBeenCalledWith({ sent: 1, failed: 0 });
  });
});
