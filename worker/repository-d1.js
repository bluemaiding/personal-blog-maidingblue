function publicMessage(row) {
  return {
    id: row.id,
    nickname: row.nickname,
    content: row.content,
    createdAt: row.createdAt,
  };
}

function adminMessage(row) {
  return {
    ...publicMessage(row),
    status: row.status,
    moderatedAt: row.moderatedAt,
  };
}

export class D1Repository {
  constructor(database) {
    this.database = database;
  }

  async getStats() {
    const [visits, messages] = await this.database.batch([
      this.database.prepare("SELECT total_visits AS totalVisits FROM site_stats WHERE id = 'site'"),
      this.database.prepare("SELECT COUNT(*) AS approvedMessages FROM messages WHERE status = 'approved'"),
    ]);
    return {
      totalVisits: Number(visits.results[0]?.totalVisits || 0),
      approvedMessages: Number(messages.results[0]?.approvedMessages || 0),
    };
  }

  async recordVisit(now) {
    await this.database.prepare(
      `INSERT INTO site_stats (id, total_visits, updated_at) VALUES ('site', 1, ?)
       ON CONFLICT(id) DO UPDATE SET total_visits = total_visits + 1, updated_at = excluded.updated_at`,
    ).bind(now).run();
  }

  async listPublicMessages({ limit, offset }) {
    const rows = await this.database.prepare(
      `SELECT id, nickname, content, created_at AS createdAt
       FROM messages WHERE status = 'approved'
       ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    ).bind(limit, offset).all();
    const count = await this.database.prepare(
      "SELECT COUNT(*) AS total FROM messages WHERE status = 'approved'",
    ).first();
    return {
      messages: rows.results.map(publicMessage),
      total: Number(count.total),
      hasMore: offset + rows.results.length < Number(count.total),
    };
  }

  async createMessage({ nickname, content, fingerprint, now }) {
    const cutoff = new Date(Date.parse(now) - 60000).toISOString();
    const slot = await this.database.prepare(
      `INSERT INTO submission_limits (fingerprint, last_submitted_at) VALUES (?, ?)
       ON CONFLICT(fingerprint) DO UPDATE SET last_submitted_at = excluded.last_submitted_at
       WHERE submission_limits.last_submitted_at < ?`,
    ).bind(fingerprint, now, cutoff).run();
    if (!slot.meta.changes) return { rateLimited: true };
    const message = {
      id: crypto.randomUUID(),
      nickname,
      content,
      status: 'pending',
      createdAt: now,
    };
    await this.database.prepare(
      `INSERT INTO messages (id, nickname, content, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`,
    ).bind(message.id, nickname, content, now).run();
    return { message };
  }

  async listAdminMessages({ status, limit, offset }) {
    const where = status ? 'WHERE status = ?' : '';
    const countWhere = where;
    const parameters = status ? [status, limit, offset] : [limit, offset];
    const rows = await this.database.prepare(
      `SELECT id, nickname, content, status, created_at AS createdAt, moderated_at AS moderatedAt
       FROM messages ${where} ORDER BY created_at DESC, id DESC LIMIT ? OFFSET ?`,
    ).bind(...parameters).all();
    const count = await this.database.prepare(
      `SELECT COUNT(*) AS total FROM messages ${countWhere}`,
    ).bind(...(status ? [status] : [])).first();
    return {
      messages: rows.results.map(adminMessage),
      total: Number(count.total),
      hasMore: offset + rows.results.length < Number(count.total),
    };
  }

  async setMessageStatus(id, status, now) {
    const result = await this.database.prepare(
      'UPDATE messages SET status = ?, moderated_at = ? WHERE id = ?',
    ).bind(status, now, id).run();
    return Boolean(result.meta.changes);
  }

  async deleteMessage(id) {
    const result = await this.database.prepare('DELETE FROM messages WHERE id = ?').bind(id).run();
    return Boolean(result.meta.changes);
  }

  async purgeSubmissionLimits(olderThan) {
    await this.database.prepare(
      'DELETE FROM submission_limits WHERE last_submitted_at < ?',
    ).bind(olderThan).run();
  }

  async exportData() {
    const messages = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await this.database.prepare(
        `SELECT id, nickname, content, status, created_at AS createdAt, moderated_at AS moderatedAt
         FROM messages ORDER BY created_at ASC, id ASC LIMIT 500 OFFSET ?`,
      ).bind(offset).all();
      messages.push(...batch.results.map(adminMessage));
      if (batch.results.length < 500) break;
    }
    const stats = await this.getStats();
    return {
      version: 1,
      exportedAt: new Date().toISOString(),
      stats: { ...stats, totalMessages: messages.length },
      messages,
    };
  }
}
