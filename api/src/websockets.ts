import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';

interface QnAMessage {
  type: 'qna_new' | 'qna_upvote' | 'qna_edit' | 'qna_delete';
  id: string;
  text?: string;
  author?: string;
}

interface QuizMessage {
  type: 'quiz_start' | 'quiz_answer' | 'quiz_leaderboard';
  questionId?: string;
  answerIndex?: number;
  score?: number;
}

export function setupWebSocketServer(server: Server) {
  const wss = new WebSocketServer({ server, path: '/ws' });

  // In-memory state for demo
  const questions: any[] = [];
  
  wss.on('connection', (ws) => {
    
    // Send initial state
    ws.send(JSON.stringify({ type: 'qna_init', data: questions }));

    ws.on('message', (message) => {
      try {
        const data = JSON.parse(message.toString());
        
        if (data.type === 'qna_new') {
          const newQ = { id: crypto.randomUUID(), text: data.text, author: data.author, upvotes: 0 };
          questions.push(newQ);
          broadcast(wss, { type: 'qna_new', data: newQ });
        } 
        else if (data.type === 'qna_upvote') {
          const q = questions.find(q => q.id === data.id);
          if (q) {
            q.upvotes += 1;
            broadcast(wss, { type: 'qna_upvote', id: data.id, upvotes: q.upvotes });
          }
        }
        else if (data.type === 'qna_edit') {
          const q = questions.find(q => q.id === data.id);
          if (q) {
            q.text = data.text;
            broadcast(wss, { type: 'qna_edit', id: data.id, text: data.text });
          }
        }
        else if (data.type === 'qna_delete') {
          const index = questions.findIndex(q => q.id === data.id);
          if (index !== -1) {
            questions.splice(index, 1);
            broadcast(wss, { type: 'qna_delete', id: data.id });
          }
        }
        // ================= QUIZ ENGINE =================
        else if (data.type === 'quiz_join') {
          // data: { sessionCode, userId, username }
          // We could store ws.sessionCode = data.sessionCode
          (ws as any).sessionCode = data.sessionCode;
          (ws as any).userId = data.userId;
          broadcast(wss, { type: 'participant_update', sessionCode: data.sessionCode, userId: data.userId, username: data.username, joined: true });
        }
        else if (data.type === 'quiz_start') {
          // Host pushes question
          // data: { sessionCode, question: string, options: string[], correctIndex: number }
          broadcast(wss, { 
            type: 'quiz_start', 
            sessionCode: data.sessionCode, 
            question: data.question, 
            options: data.options 
          });
          // State could be tracked in valkey if needed, but for now we relay
        }
        else if (data.type === 'quiz_answer') {
          // Student answers
          // data: { sessionCode, answerIndex, timeTaken }
          // We could score this, but let's relay to host for now
          broadcast(wss, { 
            type: 'quiz_answer_submitted', 
            sessionCode: data.sessionCode, 
            userId: (ws as any).userId 
          });
        }
        else if (data.type === 'quiz_reveal') {
          // Host reveals answer
          broadcast(wss, { 
            type: 'quiz_reveal', 
            sessionCode: data.sessionCode, 
            correctIndex: data.correctIndex 
          });
        }
        else if (data.type === 'system_notification') {
          broadcast(wss, data);
        }

      } catch (e) {
        console.error('WS Error:', e);
      }
    });
  });
}

function broadcast(wss: WebSocketServer, message: any) {
  const msgString = JSON.stringify(message);
  wss.clients.forEach((client) => {
    if (client.readyState === WebSocket.OPEN) {
      client.send(msgString);
    }
  });
}
