import { AI_LIMITS } from "../app/constants.js";

class SessionMemoryManager {
  constructor() {
    this.sessions = new Map();
  }

  _key(owner, generation) {
    return `${owner || "anonymous"}:${generation || 0}`;
  }

  get(owner, generation) {
    const key = this._key(owner, generation);
    let session = this.sessions.get(key);
    if (!session) {
      session = {
        history: [],
        entities: {
          activeCourse: null,
          activeSemester: null,
          activeScore: null,
          activeScope: null,
          activeTargetGpa: null,
          activeIntent: null,
          lastQuestion: null,
          lastToolSummary: null,
        },
        createdAt: Date.now(),
      };
      this.sessions.set(key, session);
    }
    return session;
  }

  recordTurn(owner, generation, userMessage, assistantReply, metadata = {}) {
    const session = this.get(owner, generation);
    session.history.push(
      {
        role: "user",
        content: String(userMessage).slice(0, AI_LIMITS.QUESTION_CHARS),
      },
      {
        role: "assistant",
        content: String(assistantReply).slice(0, AI_LIMITS.HISTORY_REPLY_CHARS),
      }
    );

    while (
      session.history.length > AI_LIMITS.HISTORY_MESSAGES ||
      session.history.reduce((sum, m) => sum + m.content.length, 0) >
        AI_LIMITS.HISTORY_CHARS
    ) {
      session.history.splice(0, 2);
    }

    session.entities.lastQuestion = userMessage;
    if (metadata.intent) session.entities.activeIntent = metadata.intent;
    if (metadata.scope) session.entities.activeScope = metadata.scope;
    if (metadata.course) session.entities.activeCourse = metadata.course;
    if (metadata.subject) session.entities.activeCourse = metadata.subject;
    if (metadata.semester) session.entities.activeSemester = metadata.semester;
    if (metadata.score !== undefined)
      session.entities.activeScore = metadata.score;
    if (metadata.target !== undefined)
      session.entities.activeTargetGpa = metadata.target;
    if (metadata.toolSummary)
      session.entities.lastToolSummary = String(metadata.toolSummary).slice(
        0,
        500
      );
  }

  clear(owner, generation) {
    if (owner || generation) {
      this.sessions.delete(this._key(owner, generation));
    } else {
      this.sessions.clear();
    }
  }

  clearAllExcept(currentOwner, currentGeneration) {
    const keepKey = this._key(currentOwner, currentGeneration);
    for (const key of this.sessions.keys()) {
      if (key !== keepKey) {
        this.sessions.delete(key);
      }
    }
  }
}

export const memoryManager = new SessionMemoryManager();
