import { Hono } from 'hono';
import { db } from '../db';
import { qnaBoards, questions, questionAnswers, questionVotes, questionAnswerVotes } from '../../db/schema/06_qna';
import { users, students, teachers } from '../../db/schema/02_auth';
import { eq, and, sql, desc } from 'drizzle-orm';
import { jwtMiddleware, roleMiddleware } from '../middleware/auth';
import { valkey } from '../valkey';
import { streamSSE } from 'hono/streaming';
import Redis from 'ioredis';

const qnaRoutes = new Hono();

// All routes require auth
qnaRoutes.use('*', jwtMiddleware());

// GET /sse - Real-time event stream
qnaRoutes.get('/sse', jwtMiddleware(), async (c) => {
  const subscriber = new Redis({
    host: process.env.VALKEY_HOST || '127.0.0.1',
    port: parseInt(process.env.VALKEY_PORT || '6379'),
  });

  return streamSSE(c, async (stream) => {
    subscriber.subscribe('qna_events');
    
    subscriber.on('message', (channel, message) => {
      if (channel === 'qna_events') {
        const payload = JSON.parse(message);
        stream.writeSSE({
          data: message,
          event: payload.type,
        });
      }
    });

    c.req.raw.signal.addEventListener('abort', () => {
      subscriber.quit();
    });
    
    while (true) {
      if (c.req.raw.signal.aborted) break;
      await stream.writeSSE({ event: 'ping', data: '1' });
      await new Promise(r => setTimeout(r, 20000));
    }
  });
});

// GET /boards/:board_id/questions - Fetch questions for a board
qnaRoutes.get('/boards/:board_id/questions', async (c) => {
  try {
    const boardId = c.req.param('board_id');
    
    const qs = await db.select({
      id: questions.id,
      content: questions.content,
      tags: questions.tags,
      status: questions.status,
      upvote_count: questions.upvote_count,
      is_anonymous: questions.is_anonymous,
      created_at: questions.created_at,
      student_name: students.display_name,
    })
    .from(questions)
    .leftJoin(students, eq(questions.student_id, students.user_id))
    .where(and(eq(questions.board_id, boardId), eq(questions.status, 'approved')))
    .orderBy(desc(questions.upvote_count), desc(questions.created_at));

    const formattedQs = qs.map(q => ({
      ...q,
      student_name: q.is_anonymous ? 'Anonymous' : q.student_name
    }));

    return c.json({ success: true, questions: formattedQs });
  } catch (err: any) {
    console.error('Fetch questions error:', err);
    return c.json({ error: 'Failed to fetch questions' }, 500);
  }
});

// POST /boards/:board_id/questions - Create a question
qnaRoutes.post('/boards/:board_id/questions', async (c) => {
  try {
    const user = c.get('user');
    const boardId = c.req.param('board_id');
    const { content, tags, is_anonymous, is_live_session } = await c.req.json();

    if (!content) return c.json({ error: 'Content is required' }, 400);

    const [newQ] = await db.insert(questions).values({
      board_id: boardId,
      student_id: user.type === 'student' ? user.uid : null,
      content,
      tags: tags || [],
      is_anonymous: is_anonymous || false,
      is_live_session: is_live_session || false,
      status: 'pending'
    }).returning();

    valkey.publish('qna_events', JSON.stringify({ type: 'new_question', data: newQ }));

    return c.json({ success: true, question: newQ });
  } catch (err: any) {
    console.error('Post question error:', err);
    return c.json({ error: 'Failed to post question' }, 500);
  }
});

// GET /questions/:id/answers - Fetch answers for a question
qnaRoutes.get('/questions/:id/answers', async (c) => {
  try {
    const questionId = c.req.param('id');

    const ans = await db.select({
      id: questionAnswers.id,
      content: questionAnswers.content,
      is_official: questionAnswers.is_official,
      upvote_count: questionAnswers.upvote_count,
      created_at: questionAnswers.created_at,
      author_username: users.username,
      author_type: users.user_type
    })
    .from(questionAnswers)
    .innerJoin(users, eq(questionAnswers.author_id, users.id))
    .where(eq(questionAnswers.question_id, questionId))
    .orderBy(desc(questionAnswers.is_official), desc(questionAnswers.upvote_count));

    return c.json({ success: true, answers: ans });
  } catch (err: any) {
    console.error('Fetch answers error:', err);
    return c.json({ error: 'Failed to fetch answers' }, 500);
  }
});

// POST /questions/:id/answers - Post an answer
qnaRoutes.post('/questions/:id/answers', roleMiddleware(['teacher', 'staff', 'admin', 'developer', 'superadmin']), async (c) => {
  try {
    const user = c.get('user');
    const questionId = c.req.param('id');
    const { content } = await c.req.json();

    if (!content) return c.json({ error: 'Content is required' }, 400);

    const [newAnswer] = await db.insert(questionAnswers).values({
      question_id: questionId,
      author_id: user.uid,
      content
    }).returning();

    valkey.publish('qna_events', JSON.stringify({ type: 'new_answer', data: newAnswer }));

    return c.json({ success: true, answer: newAnswer });
  } catch (err: any) {
    console.error('Post answer error:', err);
    return c.json({ error: 'Failed to post answer' }, 500);
  }
});

// POST /answers/:id/upvote - Upvote an answer
qnaRoutes.post('/answers/:id/upvote', async (c) => {
  try {
    const user = c.get('user');
    const answerId = c.req.param('id');

    await db.insert(questionAnswerVotes).values({
      answer_id: answerId,
      user_id: user.uid
    }).onConflictDoNothing();

    const [{ count: voteCount }] = await db.select({ count: sql<number>`count(*)::int` })
      .from(questionAnswerVotes)
      .where(eq(questionAnswerVotes.answer_id, answerId));

    await db.update(questionAnswers).set({ upvote_count: voteCount }).where(eq(questionAnswers.id, answerId));

    valkey.publish('qna_events', JSON.stringify({ type: 'upvote_update', id: answerId, count: voteCount, type_target: 'answer' }));

    return c.json({ success: true, upvote_count: voteCount });
  } catch (err: any) {
    console.error('Upvote error:', err);
    return c.json({ error: 'Failed to upvote' }, 500);
  }
});

// PATCH /answers/:id/official - Mark an answer as official
qnaRoutes.patch('/answers/:id/official', roleMiddleware(['teacher', 'staff', 'admin', 'developer', 'superadmin']), async (c) => {
  try {
    const answerId = c.req.param('id');

    const ans = await db.select().from(questionAnswers).where(eq(questionAnswers.id, answerId)).limit(1);
    if (!ans.length) return c.json({ error: 'Answer not found' }, 404);

    const questionId = ans[0].question_id;

    await db.transaction(async (tx) => {
      await tx.update(questionAnswers)
        .set({ is_official: false })
        .where(and(eq(questionAnswers.question_id, questionId), eq(questionAnswers.is_official, true)));

      await tx.update(questionAnswers)
        .set({ is_official: true })
        .where(eq(questionAnswers.id, answerId));
    });

    valkey.publish('qna_events', JSON.stringify({ type: 'official_update', question_id: questionId, answer_id: answerId }));

    return c.json({ success: true, message: 'Answer marked as official' });
  } catch (err: any) {
    console.error('Official answer error:', err);
    if (err.message?.includes('uq_one_official_answer') || err.code === '23505') {
      return c.json({ error: 'This question already has an official answer.' }, 409);
    }
    return c.json({ error: 'Failed to mark answer as official' }, 500);
  }
});

export default qnaRoutes;
