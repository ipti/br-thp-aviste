import { Injectable } from '@nestjs/common';
import { meuben_terms_cache, Prisma } from '@prisma/client';
import { randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { TermsUpstreamError } from './terms-client.service';
import { ClassroomSummary, cleanSummary, Snapshot, snapshotExpiry, TermError, TermSummary } from './terms.types';

type Summary = TermSummary | ClassroomSummary;
@Injectable()
export class TermsCache {
  private readonly inFlight = new Map<string, Promise<Snapshot<Summary>>>();
  constructor(private readonly prisma: PrismaService) {}

  private view<T extends Summary>(row: meuben_terms_cache): Snapshot<T> {
    return { data: row.data as unknown as T | null, checkedAt: row.checked_at?.toISOString() ?? null,
      expiresAt: row.expires_at?.toISOString() ?? null, attemptedAt: row.attempted_at?.toISOString() ?? null,
      error: row.error_code as TermError | null,
      refreshing: !!row.lease_until && row.lease_until.getTime() > Date.now(),
    };
  }
  async peek<T extends Summary>(key: string): Promise<Snapshot<T> | null> {
    const row = await this.prisma.meuben_terms_cache.findUnique({ where: { key } });
    return row ? this.view<T>(row) : null;
  }
  async seed(key: string, summary: TermSummary): Promise<void> {
    const data = cleanSummary(summary);
    await this.prisma.meuben_terms_cache.upsert({ where: { key }, create: { key }, update: {} });
    await this.prisma.meuben_terms_cache.updateMany({
      where: { key, OR: [{ checked_at: null }, { checked_at: { lte: new Date(data.checkedAt) } }] },
      data: { data: data as unknown as Prisma.InputJsonValue, checked_at: new Date(data.checkedAt),
        expires_at: snapshotExpiry(data), error_code: null, retry_at: null },
    });
  }
  load<T extends Summary>(key: string, fetch: () => Promise<T>, force = false): Promise<Snapshot<T>> {
    const existing = this.inFlight.get(key);
    if (existing) return existing as Promise<Snapshot<T>>;
    const request = this.refresh(key, fetch, force).finally(() => this.inFlight.delete(key));
    this.inFlight.set(key, request);
    return request;
  }
  private async refresh<T extends Summary>(key: string, fetch: () => Promise<T>, force: boolean): Promise<Snapshot<T>> {
    const row = await this.prisma.meuben_terms_cache.upsert({ where: { key }, create: { key }, update: {} });
    const now = new Date();
    if ((row.retry_at && row.retry_at > now) || (!force && !row.error_code && row.data && row.expires_at && row.expires_at > now)) {
      return this.view<T>(row);
    }
    const lease = randomUUID();
    const acquired = await this.prisma.meuben_terms_cache.updateMany({
      where: { key, OR: [{ lease_until: null }, { lease_until: { lt: now } }] },
      data: { lease, lease_until: new Date(Date.now() + 180000), attempted_at: now },
    });
    if (!acquired.count) return (await this.peek<T>(key))!;
    try {
      const data = await fetch();
      await this.prisma.meuben_terms_cache.updateMany({
        where: { key, lease, OR: [{ checked_at: null }, { checked_at: { lte: new Date(data.checkedAt) } }] },
        data: { data: data as unknown as Prisma.InputJsonValue, checked_at: new Date(data.checkedAt),
          expires_at: snapshotExpiry(data), error_code: null, retry_at: null },
      });
    } catch (error) {
      // No Axios objects, query strings, identifiers or upstream messages are stored.
      await this.prisma.meuben_terms_cache.updateMany({ where: { key, lease }, data: {
        error_code: error instanceof TermsUpstreamError ? error.code : 'UNAVAILABLE',
        retry_at: new Date(Date.now() + 60000),
      } });
    } finally {
      await this.prisma.meuben_terms_cache.updateMany({ where: { key, lease }, data: { lease: null, lease_until: null } });
    }
    return (await this.peek<T>(key))!;
  }
}
