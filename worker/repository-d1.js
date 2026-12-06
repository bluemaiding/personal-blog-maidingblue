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

function note(row) {
  const value = {
    id: row.id,
    content: row.content,
    mood: row.mood,
    notedOn: row.notedOn,
    notedTime: row.notedTime || null,
    likeCount: Number(row.likeCount || 0),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
  if (row.liked !== undefined) value.liked = Boolean(row.liked);
  return value;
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

  async listNotes({ limit, offset, visitorHash = '' }) {
    const rows = await this.database.prepare(
      `SELECT id, content, mood, noted_on AS notedOn, noted_time AS notedTime, created_at AS createdAt, updated_at AS updatedAt,
       (SELECT COUNT(*) FROM note_likes WHERE note_likes.note_id = notes.id) AS likeCount,
       EXISTS (SELECT 1 FROM note_likes WHERE note_likes.note_id = notes.id AND visitor_hash = ?) AS liked
       FROM notes ORDER BY noted_on DESC, COALESCE(noted_time, '') DESC, created_at DESC, id DESC LIMIT ? OFFSET ?`,
    ).bind(visitorHash, limit, offset).all();
    const count = await this.database.prepare('SELECT COUNT(*) AS total FROM notes').first();
    return {
      notes: rows.results.map(note),
      total: Number(count.total),
      hasMore: offset + rows.results.length < Number(count.total),
    };
  }

  async listNoteMonths() {
    const rows = await this.database.prepare(
      `SELECT substr(noted_on, 1, 7) AS month, COUNT(*) AS count
       FROM notes GROUP BY month ORDER BY month DESC`,
    ).all();
    return rows.results.map(row => ({ month: row.month, count: Number(row.count) }));
  }

  async createNote({ content, mood, notedOn, notedTime, now }) {
    const item = { id: crypto.randomUUID(), content, mood, notedOn, notedTime, createdAt: now, updatedAt: now };
    await this.database.prepare(
      `INSERT INTO notes (id, content, mood, noted_on, noted_time, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    ).bind(item.id, content, mood, notedOn, notedTime, now, now).run();
    return item;
  }

  async updateNote(id, { content, mood, notedOn, notedTime, now }) {
    const result = await this.database.prepare(
      `UPDATE notes SET content = ?, mood = ?, noted_on = ?, noted_time = ?, updated_at = ? WHERE id = ?`,
    ).bind(content, mood, notedOn, notedTime, now, id).run();
    return Boolean(result.meta.changes);
  }

  async likeNote(id, visitorHash, now) {
    const exists = await this.database.prepare('SELECT id FROM notes WHERE id = ?').bind(id).first();
    if (!exists) return null;
    await this.database.prepare(
      'INSERT OR IGNORE INTO note_likes (note_id, visitor_hash, created_at) VALUES (?, ?, ?)',
    ).bind(id, visitorHash, now).run();
    return { liked: true, likeCount: await this.noteLikeCount(id) };
  }

  async unlikeNote(id, visitorHash) {
    const exists = await this.database.prepare('SELECT id FROM notes WHERE id = ?').bind(id).first();
    if (!exists) return null;
    await this.database.prepare(
      'DELETE FROM note_likes WHERE note_id = ? AND visitor_hash = ?',
    ).bind(id, visitorHash).run();
    return { liked: false, likeCount: await this.noteLikeCount(id) };
  }

  async noteLikeCount(id) {
    const row = await this.database.prepare(
      'SELECT COUNT(*) AS count FROM note_likes WHERE note_id = ?',
    ).bind(id).first();
    return Number(row.count);
  }

  async deleteNote(id) {
    const results = await this.database.batch([
      this.database.prepare('DELETE FROM note_likes WHERE note_id = ?').bind(id),
      this.database.prepare('DELETE FROM notes WHERE id = ?').bind(id),
    ]);
    return Boolean(results[1].meta.changes);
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
    const notes = [];
    for (let offset = 0; ; offset += 500) {
      const batch = await this.database.prepare(
        `SELECT id, content, mood, noted_on AS notedOn, noted_time AS notedTime, created_at AS createdAt, updated_at AS updatedAt,
         (SELECT COUNT(*) FROM note_likes WHERE note_likes.note_id = notes.id) AS likeCount
         FROM notes ORDER BY noted_on ASC, created_at ASC, id ASC LIMIT 500 OFFSET ?`,
      ).bind(offset).all();
      notes.push(...batch.results.map(note));
      if (batch.results.length < 500) break;
    }
    const stats = await this.getStats();
    return {
      version: 2,
      exportedAt: new Date().toISOString(),
      stats: { ...stats, totalMessages: messages.length, totalNotes: notes.length },
      messages,
      notes,
    };
  }
}
