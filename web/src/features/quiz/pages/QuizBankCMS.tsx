import React, { useState, useEffect, useRef } from 'react';
import Papa from 'papaparse';
import { API_BASE } from '../../../core/api';

const QuizBankCMS = () => {
  const [questions, setQuestions] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [formData, setFormData] = useState({
    question: '',
    options: ['', '', '', ''],
    correctIndex: 0,
    category: 'General'
  });
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const token = localStorage.getItem('token') || sessionStorage.getItem('token');

  const fetchQuestions = async () => {
    try {
      const res = await fetch(`${API_BASE}/api/quiz/questions`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      const data = await res.json();
      if (data.success) {
        setQuestions(data.data);
      }
    } catch (e) {
      console.error(e);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    fetchQuestions();
  }, []);

  const handleOptionChange = (index: number, value: string) => {
    const newOptions = [...formData.options];
    newOptions[index] = value;
    setFormData({ ...formData, options: newOptions });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formData.question.trim() || formData.options.some(o => !o.trim())) {
      alert("Please fill in the question and all options.");
      return;
    }

    try {
      const res = await fetch(`${API_BASE}/api/quiz/questions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify(formData)
      });
      const data = await res.json();
      if (data.success) {
        setIsFormOpen(false);
        setFormData({
          question: '',
          options: ['', '', '', ''],
          correctIndex: 0,
          category: 'General'
        });
        fetchQuestions();
      } else {
        alert(data.error || 'Failed to create question');
      }
    } catch (e: any) {
      alert(e.message);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this question?")) return;
    try {
      const res = await fetch(`${API_BASE}/api/quiz/questions/${id}`, {
        method: 'DELETE',
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (res.ok) {
        fetchQuestions();
      }
    } catch (e) {
      console.error(e);
    }
  };

  const handleBulkUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    Papa.parse(file, {
      header: true,
      skipEmptyLines: true,
      complete: async (results) => {
        try {
          const questions = results.data.map((row: any) => {
            const correctLetter = (row['Correct Option (A/B/C/D)'] || 'A').toUpperCase().trim();
            const correctIndex = correctLetter === 'A' ? 0 : correctLetter === 'B' ? 1 : correctLetter === 'C' ? 2 : correctLetter === 'D' ? 3 : 0;
            return {
              question: row['Question'],
              options: [row['Option A'], row['Option B'], row['Option C'], row['Option D']],
              correctIndex,
              category: row['Category'] || 'General'
            };
          }).filter((q) => q.question && q.options[0]);

          if (questions.length === 0) {
            alert('No valid questions found in CSV.');
            return;
          }

          const res = await fetch(`${API_BASE}/api/quiz/questions/bulk`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${token}`
            },
            body: JSON.stringify({ questions })
          });
          const data = await res.json();
          if (data.success) {
            alert(`Successfully imported ${data.count} questions!`);
            fetchQuestions();
          } else {
            alert('Failed to import: ' + data.error);
          }
        } catch (err: any) {
          alert('Error importing: ' + err.message);
        }
        if (fileInputRef.current) fileInputRef.current.value = '';
      }
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '24px' }}>
      <div className="panel-head" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <div>
          <h2 style={{ fontSize: '24px', fontWeight: 700 }}>Quiz Question Bank</h2>
          <p style={{ color: 'var(--muted)' }}>Manage questions for live quiz sessions.</p>
        </div>
        <div style={{ display: 'flex', gap: '12px' }}>
          <input 
            type="file" 
            accept=".csv" 
            ref={fileInputRef} 
            onChange={handleBulkUpload} 
            style={{ display: 'none' }} 
          />
          <button 
            onClick={() => fileInputRef.current?.click()}
            className="dash-btn-outline"
          >
            Bulk Import (CSV)
          </button>
          <button 
            onClick={() => setIsFormOpen(!isFormOpen)}
            className="dash-btn-primary"
          >
            {isFormOpen ? 'Cancel' : 'Add Question'}
          </button>
        </div>
      </div>

      {isFormOpen && (
        <div className="panel" style={{ padding: '24px', border: '2px solid var(--brand-primary)' }}>
          <h3 style={{ marginBottom: '16px' }}>Create New Question</h3>
          <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
            <div>
              <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>Question text</label>
              <input 
                type="text" 
                value={formData.question}
                onChange={e => setFormData({...formData, question: e.target.value})}
                placeholder="E.g., What is the capital of France?"
                style={{ width: '100%' }}
              />
            </div>
            
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              {formData.options.map((opt, i) => (
                <div key={i}>
                  <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>Option {['A', 'B', 'C', 'D'][i]}</label>
                  <input 
                    type="text" 
                    value={opt}
                    onChange={e => handleOptionChange(i, e.target.value)}
                    placeholder={`Option ${i+1}`}
                    style={{ width: '100%' }}
                  />
                </div>
              ))}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '16px' }}>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>Correct Option</label>
                <select 
                  value={formData.correctIndex}
                  onChange={e => setFormData({...formData, correctIndex: parseInt(e.target.value)})}
                  style={{ width: '100%', padding: '12px', border: '1px solid var(--border-color)', borderRadius: '12px' }}
                >
                  <option value={0}>Option A</option>
                  <option value={1}>Option B</option>
                  <option value={2}>Option C</option>
                  <option value={3}>Option D</option>
                </select>
              </div>
              <div>
                <label style={{ display: 'block', marginBottom: '8px', fontWeight: 600 }}>Category</label>
                <input 
                  type="text" 
                  value={formData.category}
                  onChange={e => setFormData({...formData, category: e.target.value})}
                  placeholder="General"
                  style={{ width: '100%' }}
                />
              </div>
            </div>

            <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '16px' }}>
              <button type="submit" className="dash-btn-primary">Save Question</button>
            </div>
          </form>
        </div>
      )}

      <div className="panel" style={{ padding: '0' }}>
        {isLoading ? (
          <div style={{ padding: '40px', textAlign: 'center' }}>Loading...</div>
        ) : questions.length === 0 ? (
          <div style={{ padding: '40px', textAlign: 'center', color: 'var(--muted)' }}>
            No questions found. Create one above!
          </div>
        ) : (
          <table className="dash-table" style={{ width: '100%', borderCollapse: 'collapse' }}>
            <thead>
              <tr>
                <th style={{ padding: '16px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Question</th>
                <th style={{ padding: '16px', textAlign: 'left', borderBottom: '1px solid var(--border)' }}>Category</th>
                <th style={{ padding: '16px', textAlign: 'right', borderBottom: '1px solid var(--border)' }}>Actions</th>
              </tr>
            </thead>
            <tbody>
              {questions.map((q) => (
                <tr key={q.id}>
                  <td style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>
                    <div style={{ fontWeight: 600 }}>{q.body}</div>
                    <div style={{ fontSize: '13px', color: 'var(--muted)', marginTop: '4px' }}>
                      Correct: {q.options[parseInt(q.correct_option_id)] || 'N/A'}
                    </div>
                  </td>
                  <td style={{ padding: '16px', borderBottom: '1px solid var(--border)' }}>{q.category}</td>
                  <td style={{ padding: '16px', borderBottom: '1px solid var(--border)', textAlign: 'right' }}>
                    <button 
                      onClick={() => handleDelete(q.id)}
                      style={{ background: 'var(--error-tx)', color: '#fff', padding: '6px 12px', borderRadius: '6px' }}
                    >
                      Delete
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
};

export default QuizBankCMS;
