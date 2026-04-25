import {
  selectRows,
  insertRows,
  updateRows
} from "../config/db.js";

export async function getSessionByToken(sessionToken) {
  return await selectRows({
    table: "conversation_sessions",
    columns: "*",
    filters: { session_token: sessionToken },
    limit: 1,
    maybeSingle: true
  });
}

export async function createSession(sessionToken) {
  const rows = await insertRows("conversation_sessions", {
    session_token: sessionToken,
    channel: "website",
    status: "active",
    risk_level: "low"
  });

  return rows[0] || null;
}

export async function getOrCreateSession(sessionToken) {
  const existing = await getSessionByToken(sessionToken);
  if (existing) return existing;
  return await createSession(sessionToken);
}

export async function touchSession(sessionId, updates = {}) {
  const { lastIntent = null, riskLevel = null } = updates;

  const rows = await updateRows(
    "conversation_sessions",
    {
      last_message_at: new Date().toISOString(),
      last_intent: lastIntent,
      risk_level: riskLevel,
      updated_at: new Date().toISOString()
    },
    { id: sessionId }
  );

  return rows[0] || null;
}