import React, { useState, useEffect, useRef } from 'react';
import { Database, Table as TableIcon, RefreshCw, ChevronLeft, ChevronRight, Upload, AlertTriangle, Save, X } from 'lucide-react';
import { useAuth } from '../../../core/components/AuthContext';
import Papa from 'papaparse';

const DatabaseViewer = () => {
  const [tables, setTables] = useState<string[]>([]);
  const [selectedTable, setSelectedTable] = useState<string | null>(null);
  const [tableData, setTableData] = useState<any[]>([]);
  const [loadingTables, setLoadingTables] = useState(true);
  const [loadingData, setLoadingData] = useState(false);
  const [error, setError] = useState('');
  
  // Pagination
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalRecords, setTotalRecords] = useState(0);
  const limit = 50;
  const { token } = useAuth();

  // Inline Editing State
  const [editingCell, setEditingCell] = useState<{ rowIndex: number, colKey: string } | null>(null);
  const [editValue, setEditValue] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // File Upload Ref
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetchTables();
  }, []);

  useEffect(() => {
    if (selectedTable) {
      fetchTableData(selectedTable, 1);
    }
  }, [selectedTable]);

  const fetchTables = async () => {
    setLoadingTables(true);
    try {
      const res = await fetch('http://localhost:3000/api/system/db/tables', {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch tables');
      const data = await res.json();
      setTables(data.tables || []);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoadingTables(false);
    }
  };

  const fetchTableData = async (tableName: string, targetPage: number) => {
    setLoadingData(true);
    setError('');
    setEditingCell(null);
    try {
      const res = await fetch(`http://localhost:3000/api/system/db/tables/${tableName}?page=${targetPage}&limit=${limit}`, {
        headers: { 'Authorization': `Bearer ${token}` }
      });
      if (!res.ok) throw new Error('Failed to fetch table data');
      const json = await res.json();
      
      setTableData(json.data || []);
      if (json.meta) {
        setTotalPages(json.meta.totalPages);
        setTotalRecords(json.meta.total);
        setPage(json.meta.page);
      }
    } catch (err: any) {
      setError(err.message);
      setTableData([]);
    } finally {
      setLoadingData(false);
    }
  };

  const handlePageChange = (newPage: number) => {
    if (newPage >= 1 && newPage <= totalPages && selectedTable) {
      fetchTableData(selectedTable, newPage);
    }
  };

  // ---- Inline Editing Logic ----
  const getPrimaryKey = (row: any) => {
    if ('id' in row) return { key: 'id', val: row.id };
    if ('uid' in row) return { key: 'uid', val: row.uid };
    if ('username' in row) return { key: 'username', val: row.username };
    if ('code' in row) return { key: 'code', val: row.code };
    
    const idKey = Object.keys(row).find(k => k.endsWith('_id'));
    if (idKey) return { key: idKey, val: row[idKey] };
    
    return null;
  };

  const handleCellDoubleClick = (rowIndex: number, colKey: string, val: any) => {
    const row = tableData[rowIndex];
    const pk = getPrimaryKey(row);
    if (!pk) {
      alert("Cannot edit this table: No primary key (id, uid, username, code, or *_id) found.");
      return;
    }
    
    setEditingCell({ rowIndex, colKey });
    setEditValue(val === null ? '' : String(val));
  };

  const handleCellSave = async () => {
    if (!editingCell || !selectedTable) return;
    setIsSaving(true);
    
    const row = tableData[editingCell.rowIndex];
    const pk = getPrimaryKey(row);
    
    try {
      const res = await fetch(`http://localhost:3000/api/system/db/tables/${selectedTable}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({
          primaryKeyCol: pk!.key,
          primaryKeyVal: pk!.val,
          column: editingCell.colKey,
          value: editValue
        })
      });
      
      if (!res.ok) throw new Error("Failed to update cell");
      
      // Update local state
      const newData = [...tableData];
      newData[editingCell.rowIndex] = {
        ...newData[editingCell.rowIndex],
        [editingCell.colKey]: editValue
      };
      setTableData(newData);
      
    } catch (err: any) {
      alert(err.message);
    } finally {
      setIsSaving(false);
      setEditingCell(null);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter') handleCellSave();
    if (e.key === 'Escape') setEditingCell(null);
  };

  // ---- Bulk Import Logic ----
  const triggerFileUpload = () => {
    if (fileInputRef.current) fileInputRef.current.click();
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedTable) return;

    const reader = new FileReader();
    reader.onload = async (event) => {
      try {
        const text = event.target?.result as string;
        let parsedData: any[] = [];
        
        if (file.name.endsWith('.csv')) {
          const result = Papa.parse(text, { header: true, skipEmptyLines: true });
          parsedData = result.data as any[];
        } else {
          parsedData = JSON.parse(text);
        }
        
        if (!Array.isArray(parsedData) || parsedData.length === 0) throw new Error("File must contain a valid array of objects");
        
        const mode = window.confirm("Do you want to OVERWRITE the existing data? \n\nClick OK to OVERWRITE (truncate first).\nClick Cancel to APPEND.") ? 'overwrite' : 'append';
        
        setLoadingData(true);
        const res = await fetch(`http://localhost:3000/api/system/db/tables/${selectedTable}/import`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
          },
          body: JSON.stringify({ mode, data: parsedData })
        });
        
        if (!res.ok) throw new Error("Import failed");
        alert("Import successful!");
        fetchTableData(selectedTable, 1);
      } catch (err: any) {
        alert("Error parsing or importing file: " + err.message);
        setLoadingData(false);
      }
    };
    reader.readAsText(file);
    e.target.value = ''; // reset
  };

  // ---- Danger Zone (Reset) ----
  const handleReset = async (seed: boolean) => {
    const text = prompt(`DANGER: This will wipe the entire database! \n\nType "RESET" to confirm:`);
    if (text !== "RESET") {
      if (text) alert("Confirmation failed. Reset aborted.");
      return;
    }

    setLoadingData(true);
    try {
      const res = await fetch('http://localhost:3000/api/system/db/reset', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Authorization': `Bearer ${token}`
        },
        body: JSON.stringify({ seed })
      });
      if (!res.ok) throw new Error("Reset failed");
      alert(`Database successfully reset ${seed ? 'and seeded' : ''}! You may need to log back in.`);
      window.location.reload();
    } catch (err: any) {
      alert("Error resetting database: " + err.message);
      setLoadingData(false);
    }
  };

  return (
    <>
      <div className="topbar">
        <div>
          <h1>Database Viewer</h1>
          <div className="sub">Explore and query system database tables directly</div>
        </div>
        <div className="top-actions" style={{ display: 'flex', gap: '12px', alignItems: 'center' }}>
          <button className="dash-btn-outline" onClick={fetchTables} disabled={loadingTables}>
            <RefreshCw size={16} /> Refresh Schema
          </button>
          
          <div style={{ height: '24px', width: '1px', background: 'var(--border)' }}></div>
          
          <button className="dash-btn-outline" onClick={() => handleReset(false)} style={{ color: 'var(--danger-tx)', borderColor: 'var(--danger-tx)' }}>
            <AlertTriangle size={16} /> Reset DB
          </button>
          <button className="dash-btn-primary" onClick={() => handleReset(true)} style={{ background: 'var(--danger-tx)', color: '#ffffff', boxShadow: '0 8px 18px -8px rgba(220,38,38,0.5)' }}>
            <AlertTriangle size={16} /> Reset + Seed
          </button>
        </div>
      </div>

      <div className="dash-content" style={{ display: 'flex', gap: '24px', height: 'calc(100vh - 120px)' }}>
        
        {/* Sidebar: Table List */}
        <div className="panel" style={{ width: '280px', flexShrink: 0, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          <div className="panel-head" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '16px', marginBottom: 0 }}>
            <h2 style={{ fontSize: '15px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Database size={16} color="var(--primary)" /> Tables
            </h2>
          </div>
          <div style={{ flex: 1, overflowY: 'auto', padding: '12px 0' }}>
            {error && !selectedTable && (
              <div style={{ margin: '0 12px 12px', padding: '8px', background: 'var(--danger-bg)', color: 'var(--danger-tx)', borderRadius: '6px', fontSize: '12px' }}>
                {error}
              </div>
            )}
            {loadingTables ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)' }}>Loading tables...</div>
            ) : tables.length === 0 ? (
              <div style={{ padding: '20px', textAlign: 'center', color: 'var(--muted)' }}>No tables found</div>
            ) : (
              <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>
                {tables.map(t => (
                  <li key={t}>
                    <button
                      onClick={() => {
                        if (selectedTable !== t) {
                          setSelectedTable(t);
                          setPage(1);
                        }
                      }}
                      style={{
                         width: '100%',
                         textAlign: 'left',
                         padding: '10px 20px',
                         background: selectedTable === t ? 'var(--primary-soft)' : 'transparent',
                         color: selectedTable === t ? 'var(--primary)' : 'var(--text)',
                         border: 'none',
                         borderRight: selectedTable === t ? '3px solid var(--primary)' : '3px solid transparent',
                         cursor: 'pointer',
                         fontSize: '14px',
                         display: 'flex',
                         alignItems: 'center',
                         gap: '8px',
                         fontWeight: selectedTable === t ? 600 : 400
                      }}
                    >
                      <TableIcon size={14} color={selectedTable === t ? 'var(--primary)' : 'var(--muted)'} />
                      {t}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Main Area: Data Table */}
        <div className="panel" style={{ flex: 1, display: 'flex', flexDirection: 'column', overflow: 'hidden' }}>
          {!selectedTable ? (
            <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--muted)' }}>
              <Database size={48} style={{ opacity: 0.2, marginBottom: '16px' }} />
              <h3>Select a table</h3>
              <p>Choose a table from the sidebar to view its records.</p>
            </div>
          ) : (
            <>
              <div className="panel-head" style={{ borderBottom: '1px solid var(--border)', paddingBottom: '16px', marginBottom: 0 }}>
                <div>
                  <h2 style={{ fontSize: '18px' }}>{selectedTable}</h2>
                  <div className="sub">Showing {tableData.length} records • Total: {totalRecords}</div>
                  <div className="sub" style={{ color: 'var(--primary)', marginTop: '4px' }}>Double-click a cell to edit</div>
                </div>
                
                <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
                  {error && <div style={{ color: 'var(--danger-tx)', background: 'var(--danger-bg)', padding: '4px 12px', borderRadius: '4px', fontSize: '12px' }}>{error}</div>}
                  <button className="dash-btn-outline" onClick={triggerFileUpload}>
                    <Upload size={16} /> Bulk Import (CSV/JSON)
                  </button>
                  <input type="file" accept=".csv,.json" ref={fileInputRef} onChange={handleFileUpload} style={{ display: 'none' }} />
                </div>
              </div>

              <div style={{ flex: 1, overflow: 'auto', position: 'relative' }}>
                {loadingData ? (
                  <div style={{ position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(255,255,255,0.7)', zIndex: 10 }}>
                    <RefreshCw className="spin" size={24} color="var(--primary)" />
                  </div>
                ) : null}
                
                {tableData.length > 0 ? (
                  <table className="data-table" style={{ whiteSpace: 'nowrap' }}>
                    <thead>
                      <tr>
                        {Object.keys(tableData[0]).map(key => (
                          <th key={key}>{key}</th>
                        ))}
                      </tr>
                    </thead>
                    <tbody style={{ fontFamily: 'var(--font-mono)', fontSize: '13px' }}>
                      {tableData.map((row, i) => (
                        <tr key={i}>
                          {Object.entries(row).map(([key, val], j) => (
                            <td 
                              key={j} 
                              style={{ 
                                maxWidth: '300px', 
                                overflow: 'hidden', 
                                textOverflow: 'ellipsis',
                                cursor: 'cell',
                                position: 'relative'
                              }}
                              onDoubleClick={() => handleCellDoubleClick(i, key, val)}
                            >
                              {editingCell?.rowIndex === i && editingCell?.colKey === key ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                  <input 
                                    type="text" 
                                    value={editValue}
                                    onChange={(e) => setEditValue(e.target.value)}
                                    onKeyDown={handleKeyDown}
                                    autoFocus
                                    style={{ 
                                      width: '100%', 
                                      padding: '4px 8px', 
                                      border: '1px solid var(--primary)', 
                                      borderRadius: '4px',
                                      fontSize: '13px',
                                      fontFamily: 'var(--font-mono)'
                                    }}
                                  />
                                  <button 
                                    onClick={handleCellSave}
                                    disabled={isSaving}
                                    style={{ background: 'var(--primary)', color: 'white', border: 'none', padding: '4px', borderRadius: '4px', cursor: 'pointer' }}
                                  >
                                    <Save size={14} />
                                  </button>
                                  <button 
                                    onClick={() => setEditingCell(null)}
                                    style={{ background: 'var(--bg-light)', color: 'var(--text)', border: '1px solid var(--border)', padding: '4px', borderRadius: '4px', cursor: 'pointer' }}
                                  >
                                    <X size={14} />
                                  </button>
                                </div>
                              ) : (
                                val === null ? <span style={{ color: 'var(--muted)', fontStyle: 'italic' }}>null</span> 
                                : typeof val === 'object' ? JSON.stringify(val) 
                                : String(val)
                              )}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                ) : !loadingData ? (
                  <div style={{ padding: '40px', textAlign: 'center', color: 'var(--muted)' }}>No records found in this table.</div>
                ) : null}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div style={{ padding: '16px', borderTop: '1px solid var(--border)', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <div style={{ fontSize: '13px', color: 'var(--muted)' }}>
                    Page {page} of {totalPages}
                  </div>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    <button 
                      className="dash-btn-outline" 
                      onClick={() => handlePageChange(page - 1)}
                      disabled={page === 1 || loadingData}
                      style={{ padding: '6px 12px' }}
                    >
                      <ChevronLeft size={16} /> Prev
                    </button>
                    <button 
                      className="dash-btn-outline" 
                      onClick={() => handlePageChange(page + 1)}
                      disabled={page === totalPages || loadingData}
                      style={{ padding: '6px 12px' }}
                    >
                      Next <ChevronRight size={16} />
                    </button>
                  </div>
                </div>
              )}
            </>
          )}
        </div>

      </div>
    </>
  );
};

export default DatabaseViewer;
