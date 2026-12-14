import crypto from 'node:crypto';
import type { Pool } from 'pg';
import type { AuthenticatedUser, UserRole } from '../types.js';

export interface CreatedSession {
  rawToken: string;
  idHash: string;
  csrfToken: string;
  expiresAt: Date;
}

export interface ValidatedSession {
  user: AuthenticatedUser;
  sessionIdHash: string;
  csrfToken: string;
  expiresAt: Date;
}

export class SessionService {
  private readonly pool: Pool;
  private readonly sessionSecret: string;
  private readonly ttlHours: number;

  constructor(pool: Pool, sessionSecret: string, ttlHours: number) {
    this.pool = pool;
    this.sessionSecret = sessionSecret;
    this.ttlHours = ttlHours;
  }

  hashToken(rawToken: string): string {
    return crypto
      .createHmac('sha256', this.sessionSecret)
      .update(rawToken)
      .digest('hex');
  }

  async createSession(userId: string): Promise<CreatedSession> {
    const rawToken = crypto.randomBytes(32).toString('base64url');
    const idHash = this.hashToken(rawToken);
    const csrfToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + this.ttlHours * 60 * 60 * 1000);

    await this.pool.query(
      `INSERT INTO sessions (id_hash, user_id, csrf_token, expires_at)
       VALUES ($1, $2, $3, $4)`,
      [idHash, userId, csrfToken, expiresAt]
    );

    return { rawToken, idHash, csrfToken, expiresAt };
  }

  async validateSession(rawToken: string | undefined): Promise<ValidatedSession | null> {
    if (!rawToken || typeof rawToken !== 'string') {
      return null;
    }

    const idHash = this.hashToken(rawToken);
    const result = await this.pool.query<{
      user_id: string;
      email: string;
      display_name: string;
      role: UserRole;
      roll_or_code: string;
      is_active: boolean;
      csrf_token: string;
      expires_at: Date;
      revoked_at: Date | null;
    }>(
      `SELECT s.user_id, u.email, u.display_name, u.role, u.roll_or_code, u.is_active,
              s.csrf_token, s.expires_at, s.revoked_at
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.id_hash = $1`,
      [idHash]
    );

    const row = result.rows[0];
    if (!row) {
      return null;
    }
    if (!row.is_active || row.revoked_at !== null || row.expires_at.getTime() <= Date.now()) {
      return null;
    }

    return {
      user: {
        id: row.user_id,
        email: row.email,
        displayName: row.display_name,
        role: row.role,
        rollOrCode: row.roll_or_code,
      },
      sessionIdHash: idHash,
      csrfToken: row.csrf_token,
      expiresAt: row.expires_at,
    };
  }

  async revokeSessionByHash(idHash: string): Promise<void> {
    await this.pool.query(
      `UPDATE sessions SET revoked_at = NOW() WHERE id_hash = $1 AND revoked_at IS NULL`,
      [idHash]
    );
  }
}
