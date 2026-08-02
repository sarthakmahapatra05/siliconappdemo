import React, { useState, useEffect } from 'react';

const QuizHostDashboard = () => {
  const [session, setSession] = useState<any>(null);
  const [participants, setParticipants] = useState<any[]>([]);
  const [activeQuestion, setActiveQuestion] = useState<any>(null);
  const [answers, setAnswers] = useState<any[]>([]);
  const [bank, setBank] = useState<any[]>([]);
  const [selectedQIds, setSelectedQIds] = useState<string[]>([]);
  const [isQuizOver, setIsQuizOver] = useState(false);
  const [results, setResults] = useState<any[] | null>(null);
  
  const token = localStorage.getItem('token') || sessionStorage.getItem('token');
  const [es, setEs] = useState<EventSource | null>(null);

  useEffect(() => {
    fetch('http://localhost:3000/api/quiz/questions', { headers: { 'Authorization': `Bearer ${token}` } })
      .then(res => res.json())
      .then(data => { if (data.success) setBank(data.data); })
      .catch(console.error);
  }, []);

  useEffect(() => {
    return () => {
      if (es) es.close();
    };
  }, [es]);

  const startSession = async () => {
    try {
      const res = await fetch('http://localhost:3000/api/quiz/sessions', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          title: 'Live Class Quiz',
          category: 'General',
          questionIds: selectedQIds
        })
      });
      const data = await res.json();
      if (data.success) {
        setSession(data.session);
        connectSSE(data.session.code);
      } else {
        alert('Failed to start session: ' + (data.detail || data.error));
      }
    } catch (e: any) {
      console.error(e);
      alert('Error: ' + e.message);
    }
  };

  const connectSSE = (code: string) => {
    const source = new EventSource(`http://localhost:3000/api/quiz/sessions/${code}/stream?token=${token}`);
    
    source.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.type === 'participant_update' && msg.sessionCode === code) {
        setParticipants(prev => {
          if (prev.find(p => p.userId === msg.userId)) return prev;
          return [...prev, msg];
        });
      }
      else if (msg.type === 'quiz_answer_submitted' && msg.sessionCode === code) {
        setAnswers(prev => [...prev, msg]);
      }
    };
    
    setEs(source);
  };

  const toggleQuestionSelect = (id: string) => {
    setSelectedQIds(prev => prev.includes(id) ? prev.filter(q => q !== id) : [...prev, id]);
  };

  const nextQuestion = async () => {
    setAnswers([]);
    setActiveQuestion(null);
    
    const res = await fetch(`http://localhost:3000/api/quiz/sessions/${session.code}/next`, {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });
    const data = await res.json();
    if (data.success) {
      setActiveQuestion(data.data);
    } else {
      setIsQuizOver(true);
    }
  };

  const revealAnswer = async () => {
    if (!activeQuestion) return;
    await fetch(`http://localhost:3000/api/quiz/sessions/${session.code}/reveal`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'Authorization': `Bearer ${token}`
      },
      body: JSON.stringify({ correctIndex: activeQuestion.correctIndex, sq_id: activeQuestion.sq_id })
    });
  };

  const fetchResults = async () => {
    const res = await fetch(`http://localhost:3000/api/quiz/sessions/${session.code}/results`, {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await res.json();
    if (data.success) setResults(data.data);
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Live Quiz Host</h1>
          <div className="sub">Create and manage live Kahoot-style quizzes</div>
        </div>
      </div>
      
      <div className="dash-content" style={{ display: 'flex', gap: '24px', alignItems: 'flex-start' }}>
      
      {!session ? (
        <div className="panel" style={{ flex: 1, padding: '40px' }}>
          <h2 style={{ fontSize: '20px', marginBottom: '8px' }}>Build a Live Session</h2>
          <p style={{ color: 'var(--muted)', marginBottom: '24px' }}>Select questions from your bank to include in this quiz.</p>
          
          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px', marginBottom: '24px', maxHeight: '300px', overflowY: 'auto' }}>
            {bank.length === 0 ? (
              <div style={{ color: 'var(--muted)' }}>No questions in bank.</div>
            ) : bank.map(q => (
              <label key={q.id} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--surface-elevated)', borderRadius: '8px', cursor: 'pointer' }}>
                <input 
                  type="checkbox" 
                  checked={selectedQIds.includes(q.id)}
                  onChange={() => toggleQuestionSelect(q.id)}
                  style={{ width: '18px', height: '18px' }}
                />
                <span style={{ fontWeight: 500 }}>{q.body}</span>
              </label>
            ))}
          </div>

          <button 
            onClick={startSession}
            disabled={selectedQIds.length === 0}
            className="dash-btn-primary"
            style={{ fontSize: '16px', padding: '12px 24px', opacity: selectedQIds.length === 0 ? 0.5 : 1 }}
          >
            Start Quiz with {selectedQIds.length} Questions
          </button>
        </div>
      ) : (
        <div style={{ flex: 2, display: 'flex', flexDirection: 'column', gap: '24px' }}>
          
            <div className="panel" style={{ position: 'relative', overflow: 'hidden', background: 'var(--primary)', color: '#fff', textAlign: 'center', padding: '40px' }}>
              <div style={{ pointerEvents: 'none', position: 'absolute', top: 0, left: 0, width: '100%', height: '100%', opacity: 0.1, backgroundImage: 'url("https://www.transparenttextures.com/patterns/cubes.png")' }}></div>
              <h2 style={{ fontSize: '20px', opacity: 0.9, position: 'relative', zIndex: 10 }}>Join Code</h2>
              <div style={{ fontSize: '64px', fontWeight: 900, letterSpacing: '8px', margin: '10px 0', position: 'relative', zIndex: 10 }}>{session.code}</div>
              <p style={{ opacity: 0.8, position: 'relative', zIndex: 10 }}>Students enter this code in the app to join.</p>
            </div>
            
            <div className="panel">
              <div className="panel-head">
                <h2>Quiz Control</h2>
              </div>
              
              <div className="panel-body">
                {!activeQuestion ? (
                  <div style={{ padding: '20px 0', textAlign: 'center' }}>
                    {isQuizOver ? (
                      <div>
                        <h3 style={{ fontSize: '24px', marginBottom: '16px' }}>Quiz Ended!</h3>
                        {!results ? (
                          <button onClick={fetchResults} className="dash-btn-primary">View Results</button>
                        ) : (
                          <div style={{ textAlign: 'left' }}>
                            <h4 style={{ marginBottom: '16px' }}>Leaderboard</h4>
                            <table className="data-table" style={{ width: '100%' }}>
                              <thead>
                                <tr><th>Rank</th><th>Student</th><th>Answers</th><th>Score</th><th>Time (s)</th></tr>
                              </thead>
                              <tbody>
                                {results.map((r, i) => (
                                  <tr key={r.student_id}>
                                    <td>#{i+1}</td>
                                    <td>{r.full_name}</td>
                                    <td>{r.answers_submitted}</td>
                                    <td style={{ fontWeight: 'bold' }}>{r.total_score}</td>
                                    <td style={{ color: 'var(--muted)' }}>{r.total_time ? (r.total_time / 1000).toFixed(2) + 's' : '-'}</td>
                                  </tr>
                                ))}
                                {results.length === 0 && <tr><td colSpan={5}>No data.</td></tr>}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    ) : (
                      <button 
                        onClick={nextQuestion}
                        className="dash-btn-primary"
                        style={{ fontSize: '18px', padding: '16px 32px' }}
                      >
                        Start Next Question
                      </button>
                    )}
                  </div>
                ) : (
                  <div style={{ textAlign: 'center', padding: '20px 0' }}>
                    <h3 style={{ fontSize: '24px', fontWeight: 700, marginBottom: '24px' }}>{activeQuestion.question}</h3>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px', textAlign: 'left', marginBottom: '24px' }}>
                      {activeQuestion.options.map((opt: string, i: number) => (
                        <div key={i} style={{ background: 'var(--surface-elevated)', padding: '16px', borderRadius: '12px', border: '1px solid var(--border)', fontWeight: 600 }}>
                          {['A', 'B', 'C', 'D'][i]}. {opt}
                        </div>
                      ))}
                    </div>
                    
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--surface-elevated)', padding: '16px', borderRadius: '12px' }}>
                      <div style={{ fontWeight: 600 }}>Answers submitted: <span style={{ fontSize: '20px', fontWeight: 800, color: 'var(--primary)', marginLeft: '8px' }}>{answers.length}</span> / {participants.length}</div>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button 
                          onClick={revealAnswer}
                          className="dash-btn-primary"
                          style={{ background: 'var(--success-tx)' }}
                        >
                          Reveal Answer
                        </button>
                        <button 
                          onClick={nextQuestion}
                          className="dash-btn-outline"
                        >
                          Next Question
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
          </div>
          
          <div className="panel" style={{ flex: 1, minHeight: '500px', display: 'flex', flexDirection: 'column' }}>
            <div className="panel-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <h2>Lobby</h2>
              <span style={{ background: 'var(--primary-soft)', color: 'var(--primary)', padding: '4px 12px', borderRadius: '20px', fontSize: '12px', fontWeight: 800 }}>{participants.length}</span>
            </div>
            <div className="panel-body" style={{ flex: 1, overflowY: 'auto' }}>
              {participants.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--muted)', padding: '40px 0' }}>
                  <div style={{ width: '40px', height: '40px', border: '3px solid var(--border)', borderTopColor: 'var(--primary)', borderRadius: '50%', animation: 'spin 1s linear infinite', margin: '0 auto 16px' }}></div>
                  Waiting for players...
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  {participants.map((p, i) => (
                    <div key={i} style={{ display: 'flex', alignItems: 'center', gap: '12px', padding: '12px', background: 'var(--surface-elevated)', borderRadius: '8px' }}>
                      <div style={{ width: '36px', height: '36px', borderRadius: '50%', background: 'var(--primary)', color: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700 }}>
                        {p.username[0].toUpperCase()}
                      </div>
                      <span style={{ fontWeight: 600 }}>{p.username}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
          
        </div>
      )}
      </div>
    </>
  );
};

export default QuizHostDashboard;
