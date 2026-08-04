import { Hono } from 'hono';
import { db } from '../db';
import * as schema from '../../db/schema/10_quiz';
import { eq } from 'drizzle-orm';
import { jwtMiddleware } from '../middleware/auth';
import { valkey, createSubscriber } from '../valkey';
import { sql } from 'drizzle-orm';
import { streamSSE } from 'hono/streaming';

const quizRoutes = new Hono();

function generateCode() {
  return Math.random().toString(36).substring(2, 8).toUpperCase();
}

// --- Question Bank ---

// Admin/Developer: Get all questions
quizRoutes.get('/questions', jwtMiddleware(), async (c) => {
  try {
    const questions = await db.select().from(schema.quizQuestions).where(sql`${schema.quizQuestions.deleted_at} IS NULL`).orderBy(schema.quizQuestions.created_at);
    return c.json({ success: true, data: questions });
  } catch (err: any) {
    console.error("Quiz questions error:", err);
    return c.json({ error: 'Internal server error', detail: err.message }, 500);
  }
});

// Admin/Developer: Create a question
quizRoutes.post('/questions', jwtMiddleware(), async (c) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'developer' && user.role !== 'teacher') {
      return c.json({ error: 'Unauthorized' }, 403);
    }
    
    const body = await c.req.json();
    const { question, options, correctIndex, category } = body;
    
    if (!question || !options || correctIndex === undefined) {
      return c.json({ error: 'Missing required fields' }, 400);
    }

    const [newQuestion] = await db.insert(schema.quizQuestions).values({
      author_id: user.uid,
      category: category || 'General',
      body: question,
      options: options,
      correct_option_id: correctIndex.toString(),
    }).returning();

    return c.json({ success: true, data: newQuestion });
  } catch (err) {
    return c.json({ error: 'Internal server error', detail: err.message }, 500);
  }
});

// Admin/Developer: Bulk Create questions
quizRoutes.post('/questions/bulk', jwtMiddleware(), async (c) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'developer' && user.role !== 'teacher') {
      return c.json({ error: 'Unauthorized' }, 403);
    }
    
    const body = await c.req.json();
    const { questions } = body;
    
    if (!questions || !Array.isArray(questions)) {
      return c.json({ error: 'Missing questions array' }, 400);
    }

    const inserted = await db.insert(schema.quizQuestions).values(
      questions.map((q: any) => ({
        author_id: user.uid,
        category: q.category || 'General',
        body: q.question,
        options: q.options,
        correct_option_id: q.correctIndex.toString(),
      }))
    ).returning();

    return c.json({ success: true, count: inserted.length });
  } catch (err) {
    return c.json({ error: 'Internal server error', detail: err.message }, 500);
  }
});

// Admin/Developer: Delete a question
quizRoutes.delete('/questions/:id', jwtMiddleware(), async (c) => {
  try {
    const user = c.get('user');
    if (user.role !== 'admin' && user.role !== 'developer') {
      return c.json({ error: 'Unauthorized' }, 403);
    }
    
    const id = c.req.param('id');
    
    await db.update(schema.quizQuestions)
      .set({ deleted_at: new Date() })
      .where(eq(schema.quizQuestions.id, id));
      
    return c.json({ success: true });
  } catch (err) {
    return c.json({ error: 'Internal server error', detail: err.message }, 500);
  }
});

// Host: Create a new session
quizRoutes.post('/sessions', jwtMiddleware(), async (c) => {
  try {
    const body = await c.req.json();
    const user = c.get('user');

    if (user.role !== 'admin' && user.role !== 'developer' && user.role !== 'teacher') {
      return c.json({ error: 'Unauthorized' }, 403);
    }

    const code = generateCode();
    
    const [session] = await db.insert(schema.quizSessions).values({
      title: body.title || 'Live Quiz',
      category: body.category || 'General',
      host_id: user.uid,
      code
    }).returning();

    // If questions were provided, preload them into the session
    if (body.questionIds && Array.isArray(body.questionIds) && body.questionIds.length > 0) {
      const qsqToInsert = body.questionIds.map((qId: string, index: number) => ({
        session_id: session.id,
        question_id: qId,
        order_index: index,
        status: 'queued'
      }));
      await db.insert(schema.quizSessionQuestions).values(qsqToInsert);
    }

    return c.json({ success: true, session });
  } catch (err) {
    console.error('Error creating quiz session:', err);
    return c.json({ error: 'Internal server error', detail: err.message }, 500);
  }
});

// Any: Get session by code
quizRoutes.get('/sessions/by-code/:code', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  
  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);

  return c.json({ success: true, session });
});

// Any: Connect to SSE Stream
quizRoutes.get('/sessions/:code/stream', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  const user = c.get('user');

  return streamSSE(c, async (stream) => {
    try {
      const subscriber = createSubscriber();

      const channel = `quiz:session:${code}`;
      
      stream.onAbort(() => {
        subscriber.quit();
      });

      await subscriber.subscribe(channel);
      
      subscriber.on('message', async (ch, message) => {
        if (ch === channel) {
          await stream.writeSSE({
            data: message
          });
        }
      });

      // Keep connection alive
      const interval = setInterval(async () => {
        try {
          await stream.writeSSE({ data: JSON.stringify({ type: 'ping' }) });
        } catch (e) {
          clearInterval(interval);
        }
      }, 15000);

      // Hold the stream open until the client disconnects. Without the aborted
      // check this loop outlives every closed connection, leaking a timer and
      // the whole request context per disconnect — mobile browsers reconnect
      // often enough for that to matter on a small instance.
      while (!c.req.raw.signal.aborted) {
        await new Promise(r => setTimeout(r, 1000));
      }
      clearInterval(interval);
    } catch (e) {
      console.error('SSE Error:', e);
    }
  });
});

// Student: Join session
quizRoutes.post('/sessions/:code/join', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  const user = c.get('user');

  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);

  valkey.publish(`quiz:session:${code}`, JSON.stringify({
    type: 'participant_update',
    userId: user.uid,
    username: user.username || 'Student',
    sessionCode: code
  }));

  return c.json({ success: true });
});

// Host: Start next queued question
quizRoutes.post('/sessions/:code/next', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  const user = c.get('user');

  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);
  
  if (session.host_id !== user.uid) return c.json({ error: 'Forbidden' }, 403);

  // Find next queued question
  const queuedQuestions = await db.select({
    sq_id: schema.quizSessionQuestions.id,
    question_id: schema.quizSessionQuestions.question_id,
    body: schema.quizQuestions.body,
    options: schema.quizQuestions.options,
    correct_option_id: schema.quizQuestions.correct_option_id
  })
    .from(schema.quizSessionQuestions)
    .leftJoin(schema.quizQuestions, eq(schema.quizSessionQuestions.question_id, schema.quizQuestions.id))
    .where(sql`${schema.quizSessionQuestions.session_id} = ${session.id} AND ${schema.quizSessionQuestions.status} = 'queued'`)
    .orderBy(schema.quizSessionQuestions.order_index)
    .limit(1);

  if (queuedQuestions.length === 0) {
    return c.json({ success: false, message: 'No more queued questions' });
  }

  const nextQ = queuedQuestions[0];

  // Mark active
  await db.update(schema.quizSessionQuestions)
    .set({ status: 'active' })
    .where(eq(schema.quizSessionQuestions.id, nextQ.sq_id));

  // Also mark any previously active questions as locked if not revealed
  await db.update(schema.quizSessionQuestions)
    .set({ status: 'locked' })
    .where(sql`${schema.quizSessionQuestions.session_id} = ${session.id} AND ${schema.quizSessionQuestions.status} = 'active' AND ${schema.quizSessionQuestions.id} != ${nextQ.sq_id}`);

  const payload = {
    type: 'quiz_start',
    sessionCode: code,
    sq_id: nextQ.sq_id,
    question: nextQ.body,
    options: nextQ.options,
    correctIndex: parseInt(nextQ.correct_option_id || '0')
  };

  valkey.publish(`quiz:session:${code}`, JSON.stringify(payload));

  return c.json({ success: true, data: payload });
});

// Host: Reveal answer
quizRoutes.post('/sessions/:code/reveal', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  const body = await c.req.json();
  const user = c.get('user');

  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);
  
  if (session.host_id !== user.uid) return c.json({ error: 'Forbidden' }, 403);

  if (body.sq_id) {
    // Mark as revealed
    await db.update(schema.quizSessionQuestions)
      .set({ status: 'revealed' })
      .where(eq(schema.quizSessionQuestions.id, body.sq_id));

    // Calculate score for this question (update quiz_results)
    // (In a production app, you might do this via a background worker or SQL trigger, 
    // but for now we can just sum up later in /results)
  }

  valkey.publish(`quiz:session:${code}`, JSON.stringify({
    type: 'quiz_reveal',
    sessionCode: code,
    correctIndex: body.correctIndex
  }));

  return c.json({ success: true });
});

// Student: Submit answer
quizRoutes.post('/sessions/:code/answer', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();
  const body = await c.req.json();
  const user = c.get('user');

  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);

  if (body.sq_id) {
    // Check if question is still active
    const [sq] = await db.select().from(schema.quizSessionQuestions).where(eq(schema.quizSessionQuestions.id, body.sq_id));
    if (sq && sq.status === 'active') {
      try {
        await db.insert(schema.quizAnswers).values({
          session_question_id: body.sq_id,
          student_id: user.uid,
          selected_option_id: body.answerIndex.toString(),
          is_correct: body.answerIndex === body.correctIndex, // client can pass correctIndex for now or check db
          score_awarded: body.answerIndex === body.correctIndex ? 100 : 0,
          time_taken_ms: body.timeTaken || 0
        });
      } catch(e) {
         // ignore unique constraint violation (student already answered)
      }
    }
  }

  valkey.publish(`quiz:session:${code}`, JSON.stringify({
    type: 'quiz_answer_submitted',
    sessionCode: code,
    userId: user.uid,
    answerIndex: body.answerIndex
  }));

  return c.json({ success: true });
});

// Any: Get Leaderboard/Results
quizRoutes.get('/sessions/:code/results', jwtMiddleware(), async (c) => {
  const code = c.req.param('code').toUpperCase();

  const [session] = await db.select().from(schema.quizSessions).where(eq(schema.quizSessions.code, code));
  if (!session) return c.json({ error: 'Session not found' }, 404);

  // Calculate scores dynamically from answers
  // This aggregates answers by student for this session
  const results = await db.execute(sql`
    SELECT 
      u.id as student_id,
      u.full_name,
      u.username,
      COUNT(qa.id) as answers_submitted,
      SUM(qa.score_awarded) as total_score,
      SUM(qa.time_taken_ms) as total_time
    FROM quiz_answers qa
    JOIN quiz_session_questions qsq ON qa.session_question_id = qsq.id
    JOIN users u ON qa.student_id = u.id
    WHERE qsq.session_id = ${session.id}
    GROUP BY u.id, u.full_name, u.username
    ORDER BY total_score DESC, total_time ASC
  `);

  return c.json({ success: true, data: results });
});

export default quizRoutes;
