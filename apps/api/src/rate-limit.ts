/**
 * In-memory sliding-window auth throttle + temporary lockout (M8).
 * One API process runs per deployment; restart clears counters, which is fine
 * for brute-force mitigation. Keys are caller-scoped (email / IP).
 */
export type RateLimitOptions = {
  maxAttempts: number
  windowMs: number
  lockoutMs: number
}

type Bucket = {
  count: number
  windowStart: number
  blockedUntil: number
}

export type RateLimitCheck = { allowed: true } | { allowed: false; retryAfterSeconds: number }

export class AuthRateLimiter {
  private readonly buckets = new Map<string, Bucket>()

  constructor(private readonly opts: RateLimitOptions) {}

  check(key: string, nowMs: number): RateLimitCheck {
    const bucket = this.buckets.get(key)
    if (!bucket) return { allowed: true }
    if (bucket.blockedUntil > nowMs) {
      return {
        allowed: false,
        retryAfterSeconds: Math.max(1, Math.ceil((bucket.blockedUntil - nowMs) / 1000)),
      }
    }
    if (nowMs - bucket.windowStart > this.opts.windowMs) {
      this.buckets.delete(key)
    }
    return { allowed: true }
  }

  fail(key: string, nowMs: number): void {
    const existing = this.buckets.get(key)
    if (!existing || nowMs - existing.windowStart > this.opts.windowMs) {
      this.buckets.set(key, { count: 1, windowStart: nowMs, blockedUntil: 0 })
      this.prune(nowMs)
      return
    }
    existing.count += 1
    if (existing.count >= this.opts.maxAttempts) {
      existing.blockedUntil = nowMs + this.opts.lockoutMs
    }
  }

  reset(key: string): void {
    this.buckets.delete(key)
  }

  private prune(nowMs: number): void {
    if (this.buckets.size < 5000) return
    for (const [key, bucket] of this.buckets) {
      if (bucket.blockedUntil <= nowMs && nowMs - bucket.windowStart > this.opts.windowMs) {
        this.buckets.delete(key)
      }
    }
  }
}
