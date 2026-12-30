import { PrismaClient } from '@prisma/client';
import { log } from './logger';

const queryLogging = process.env.LOG_DB_QUERIES === 'true';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient; prismaQueryHook?: boolean };

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    log: queryLogging
      ? [{ emit: 'event', level: 'query' }, 'warn', 'error']
      : process.env.NODE_ENV === 'development'
        ? ['warn', 'error']
        : ['error'],
  });

if (queryLogging && !globalForPrisma.prismaQueryHook) {
  globalForPrisma.prismaQueryHook = true;
  // Emits one structured line per query when LOG_DB_QUERIES=true, for per-page query counts.
  // Query text is omitted; only the target and duration are logged.
  (prisma as unknown as { $on: (event: 'query', cb: (event: { target: string; duration: number }) => void) => void }).$on('query', (event) => {
    log('debug', 'db.query', { target: event.target.split(' ')[0], durationMs: event.duration });
  });
}

if (process.env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
