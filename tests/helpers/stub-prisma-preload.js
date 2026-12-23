// Test-only preload: replaces the shared Prisma client with an in-memory stub so the real
// API server can boot for HTTP regression tests without a local PostgreSQL instance.
// Every model delegate resolves reads to "no rows" (findUnique/findFirst -> null, findMany -> []).
const db = require('@si/db');

function delegate() {
  return new Proxy({}, {
    get(_t, method) {
      if (typeof method !== 'string') return undefined;
      return async () => {
        if (/^(findMany|groupBy)$/.test(method)) return [];
        if (method === 'count') return 0;
        if (/^(updateMany|deleteMany|createMany)$/.test(method)) return { count: 0 };
        if (method === 'aggregate') return { _count: 0, _sum: {}, _avg: {}, _min: {}, _max: {} };
        return null;
      };
    },
  });
}

const delegates = new Map();
const stub = new Proxy({}, {
  get(_t, prop) {
    if (typeof prop !== 'string') return undefined;
    if (prop === '$queryRaw' || prop === '$queryRawUnsafe') return async () => [{ ok: 1 }];
    if (prop === '$executeRaw' || prop === '$executeRawUnsafe') return async () => 0;
    if (prop === '$connect' || prop === '$disconnect') return async () => {};
    if (prop === '$transaction') {
      return async (arg) => (Array.isArray(arg) ? Promise.all(arg) : arg(stub));
    }
    if (prop === '$on' || prop === '$use') return () => {};
    if (prop === '$extends') return () => stub;
    if (prop.startsWith('$') || prop.startsWith('_')) return async () => null;
    if (prop === 'then') return undefined;
    if (!delegates.has(prop)) delegates.set(prop, delegate());
    return delegates.get(prop);
  },
});

db.prisma = stub;
