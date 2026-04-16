/**
 * lib/auditLog.js
 *
 * Writes structured audit events to the AuditLog collection.
 *
 * Design principles
 * ─────────────────
 *  • Fire-and-forget: audit failures NEVER crash the main request.
 *    Every public function swallows its own errors and logs to stderr only.
 *
 *  • Thin: routes call logAudit() explicitly after a successful write.
 *    This gives full control over what goes into `before`/`after` without
 *    black-box middleware magic.
 *
 *  • Non-blocking: callers do NOT await logAudit() — it returns a Promise
 *    that resolves when the DB write completes, but callers should not hold
 *    the response waiting for it.  (Exception: tests may await it to assert.)
 *
 * Usage — explicit call in a route handler
 * ─────────────────────────────────────────
 *   import { logAudit, AUDIT_ACTIONS } from '@/lib/auditLog';
 *
 *   // After a successful student update:
 *   logAudit(req, {
 *     action:      AUDIT_ACTIONS.STUDENT_UPDATED,
 *     targetModel: 'Student',
 *     targetId:    student._id,
 *     schoolId:    student.schoolId,
 *     before:      { status: oldStatus },
 *     after:       { status: newStatus },
 *   });
 *   // No await — don't block the response.
 *
 * Usage — withAudit HOF (declarative, simple cases)
 * ──────────────────────────────────────────────────
 *   import { withAudit, AUDIT_ACTIONS } from '@/lib/auditLog';
 *
 *   export default withErrorHandler(
 *     requireAuth(
 *       requireRole('SCHOOL_ADMIN')(
 *         withAudit(AUDIT_ACTIONS.ROLE_CHANGED)(handler)
 *       )
 *     )
 *   );
 *
 *   The HOF intercepts the response, and if status is 2xx it writes the
 *   audit log automatically with targetId = req.query.id.
 *   For richer before/after diffs use explicit logAudit() instead.
 */
import AuditLog from '@/models/AuditLog';

// ─── Action constants ─────────────────────────────────────────────────────────

export const AUDIT_ACTIONS = Object.freeze({
  // Auth
  USER_LOGIN: 'USER_LOGIN',
  USER_LOGOUT: 'USER_LOGOUT',
  PASSWORD_RESET: 'PASSWORD_RESET',

  // User management
  ROLE_CHANGED: 'ROLE_CHANGED',
  USER_DEACTIVATED: 'USER_DEACTIVATED',
  USER_REACTIVATED: 'USER_REACTIVATED',

  // Students
  STUDENT_CREATED: 'STUDENT_CREATED',
  STUDENT_UPDATED: 'STUDENT_UPDATED',
  STUDENT_DELETED: 'STUDENT_DELETED',

  // Fees
  PAYMENT_CREATED: 'PAYMENT_CREATED',
  INVOICE_GENERATED: 'INVOICE_GENERATED',
  INVOICE_UPDATED: 'INVOICE_UPDATED',
  INVOICE_VOIDED: 'INVOICE_VOIDED',

  // Marks
  MARKS_CREATED: 'MARKS_CREATED',
  MARKS_UPDATED: 'MARKS_UPDATED',

  // Admin
  SCHOOL_UPDATED: 'SCHOOL_UPDATED',
  NOTICE_DELETED: 'NOTICE_DELETED',
});

// ─── logAudit ─────────────────────────────────────────────────────────────────

/**
 * Write one audit event asynchronously.
 * All errors are caught internally — this function never rejects.
 *
 * @param {import('next').NextApiRequest & { user?: object }} req
 * @param {object}       opts
 * @param {string}       opts.action       One of AUDIT_ACTIONS
 * @param {string}       [opts.targetModel] Mongoose model name, e.g. 'Student'
 * @param {*}            [opts.targetId]   ObjectId of the affected document
 * @param {string|null}  [opts.schoolId]   Override if req.user.schoolId is wrong
 * @param {object}       [opts.before]     Previous field values (for updates)
 * @param {object}       [opts.after]      New field values (for updates)
 * @param {object}       [opts.actor]      Override actor {userId,role} if req.user absent
 * @returns {Promise<void>}
 */
export async function logAudit(
  req,
  { action, targetModel, targetId, schoolId, before, after, actor } = {}
) {
  try {
    // ── Resolve actor ──────────────────────────────────────────────────────
    const resolvedActor =
      actor ?? (req.user ? { userId: req.user.sub, role: req.user.role } : undefined);

    if (!resolvedActor?.userId) {
      // Should not happen in normal flow; log a warning and skip
      console.warn('[auditLog] logAudit called without a resolvable actor — skipping.');
      return;
    }

    // ── Resolve schoolId ───────────────────────────────────────────────────
    const resolvedSchoolId = schoolId ?? req.user?.schoolId ?? undefined;

    // ── IP / user-agent ────────────────────────────────────────────────────
    const ip =
      req.headers['x-forwarded-for']?.split(',')[0]?.trim() || req.socket?.remoteAddress || null;
    const userAgent = req.headers['user-agent'] ?? null;

    await AuditLog.create({
      schoolId: resolvedSchoolId || undefined,
      actor: resolvedActor,
      action,
      targetModel: targetModel ?? undefined,
      targetId: targetId ?? undefined,
      before: before ?? undefined,
      after: after ?? undefined,
      ip,
      userAgent,
    });
  } catch (err) {
    // Audit failures must NEVER crash the main request.
    console.error('[auditLog] Failed to write audit event:', err.message);
  }
}

// ─── withAudit HOF ────────────────────────────────────────────────────────────

/**
 * Higher-order function that automatically logs an audit event after a
 * successful (2xx) handler response.
 *
 * Intercepts res.json / res.status so it can observe the response status.
 * Only logs when the final status code is in the 2xx range.
 *
 * targetId defaults to req.query.id. For non-standard targets, use
 * explicit logAudit() calls inside the handler instead.
 *
 * @param {string} action  One of AUDIT_ACTIONS
 * @param {object} [opts]  Additional fields merged into the audit event
 * @returns {(handler: Function) => Function}
 */
export function withAudit(action, opts = {}) {
  return function auditWrapper(handler) {
    return async function auditMiddleware(req, res) {
      // ── Intercept res.status + res.json to observe the outcome ────────────
      let statusCode = 200;
      let responseBody;

      const originalStatus = res.status.bind(res);
      const originalJson = res.json.bind(res);

      res.status = (code) => {
        statusCode = code;
        return originalStatus(code);
      };

      res.json = (body) => {
        responseBody = body;
        return originalJson(body);
      };

      // ── Run the real handler ───────────────────────────────────────────────
      await handler(req, res);

      // ── Log only on success ───────────────────────────────────────────────
      if (statusCode >= 200 && statusCode < 300) {
        const targetId = opts.getTargetId?.(req, responseBody) ?? req.query?.id;
        logAudit(req, { action, targetId, ...opts }); // fire-and-forget
      }
    };
  };
}
