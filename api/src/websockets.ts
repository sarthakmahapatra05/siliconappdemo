import { WebSocketServer, WebSocket } from 'ws';
import { Server } from 'http';

interface QnAMessage {
  type: 'qna_new' | 'qna_upvote';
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
        else if (data.type.startsWith('quiz_') || data.type === 'system_notification') {
          // Simply relay quiz and system events to everyone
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
