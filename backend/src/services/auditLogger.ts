import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { Action, PermissionReasonCode, ResourceType } from '../types.js';

export interface PermissionAuditEvent {
  eventType: 'permission_decision';
  requestId: string;
  timestamp: string;
  action: Action;
  decision: 'ALLOW' | 'DENY';
  reasonCode: PermissionReasonCode;
  actorRef: string;
  resourceType: ResourceType;
}

export interface AuthAuditEvent {
  eventType: 'auth_login' | 'auth_logout';
  requestId: string;
  timestamp: string;
  outcome: 'SUCCESS' | 'FAILURE';
  reasonCode: string;
  actorRef: string;
}

export type StructuredAuditEvent = PermissionAuditEvent | AuthAuditEvent;

export class AuditLogger {
  private readonly hmacSecret: string;
  private readonly logFilePath: string | null;

  constructor(hmacSecret: string, logFilePath: string | null) {
    this.hmacSecret = hmacSecret;
    this.logFilePath = logFilePath;
    if (this.logFilePath) {
      fs.mkdirSync(path.dirname(this.logFilePath), { recursive: true });
    }
  }

  /**
   * Produces a stable pseudonymous account reference for log correlation
   * without recording emails, usernames, display names, or raw user IDs.
   */
  pseudonymizeActor(userId: string | null | undefined): string {
    if (!userId) {
      return 'anonymous';
    }
    const digest = crypto
      .createHmac('sha256', this.hmacSecret)
      .update(userId)
      .digest('hex')
      .slice(0, 16);
    return `acct_${digest}`;
  }

  emit(event: StructuredAuditEvent): void {
    const serialized = JSON.stringify(event);
    process.stdout.write(`${serialized}\n`);
    if (this.logFilePath) {
      fs.appendFileSync(this.logFilePath, `${serialized}\n`, { encoding: 'utf8', mode: 0o600 });
    }
  }
}
