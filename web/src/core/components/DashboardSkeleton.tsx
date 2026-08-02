import React from 'react';
import { Menu } from 'lucide-react';

export const DashboardSkeleton = ({ sidebarOpen, setSidebarOpen }: { sidebarOpen: boolean, setSidebarOpen: (v: boolean) => void }) => {
  return (
    <div className="dashboard-shell">
      {/* Mobile Backdrop */}
      {sidebarOpen && (
        <div className="sidebar-backdrop open" onClick={() => setSidebarOpen(false)}></div>
      )}

      {/* Sidebar Skeleton */}
      <aside className={`dash-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sb-brand">
          <div className="sb-mark skel" style={{ width: '34px', height: '34px' }}></div>
          <div style={{ flex: 1 }}>
            <div className="skel" style={{ height: '14px', width: '70%', marginBottom: '4px' }}></div>
            <div className="skel" style={{ height: '10px', width: '50%' }}></div>
          </div>
        </div>
        <nav className="sb-nav">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="sb-link" style={{ pointerEvents: 'none' }}>
              <div className="skel" style={{ width: '17px', height: '17px', borderRadius: '4px' }}></div>
              <div className="skel" style={{ height: '12px', width: `${60 + Math.random() * 20}%` }}></div>
            </div>
          ))}
        </nav>
      </aside>

      {/* Main Content Skeleton */}
      <div className="dash-main">
        <div className="topbar">
          <button className="mobile-menu-btn" onClick={() => setSidebarOpen(!sidebarOpen)}>
            <Menu size={20} />
          </button>
          <div style={{ flex: 1, marginLeft: sidebarOpen ? '0' : '10px' }}>
            <div className="skel" style={{ height: '21px', width: '150px', marginBottom: '6px' }}></div>
            <div className="skel" style={{ height: '12px', width: '200px' }}></div>
          </div>
          <div className="top-actions">
            <div className="skel" style={{ width: '38px', height: '38px', borderRadius: '9px' }}></div>
            <div className="skel" style={{ width: '38px', height: '38px', borderRadius: '9px' }}></div>
            <div className="skel" style={{ width: '100px', height: '38px', borderRadius: '9px' }}></div>
          </div>
        </div>

        <div className="dash-content">
          {/* Stat Grid Skeleton */}
          <div className="stat-grid">
            {[1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="stat-card">
                <div className="skel" style={{ width: '34px', height: '34px', borderRadius: '9px', marginBottom: '12px' }}></div>
                <div className="skel" style={{ height: '11px', width: '60%', marginBottom: '10px' }}></div>
                <div className="skel" style={{ height: '22px', width: '40%', marginBottom: '10px' }}></div>
                <div className="skel" style={{ height: '11px', width: '50%' }}></div>
              </div>
            ))}
          </div>

          {/* Grid 3 Skeleton */}
          <div className="grid-3">
            <div className="panel" style={{ padding: '16px' }}>
              <div className="skel" style={{ height: '14px', width: '30%', marginBottom: '24px' }}></div>
              <div className="skel" style={{ height: '250px', width: '100%', borderRadius: '8px' }}></div>
            </div>
            <div className="panel" style={{ padding: '16px' }}>
              <div className="skel" style={{ height: '14px', width: '40%', marginBottom: '24px' }}></div>
              {[1, 2, 3, 4].map((i) => (
                <div key={i} style={{ display: 'flex', gap: '12px', marginBottom: '16px' }}>
                  <div className="skel" style={{ width: '30px', height: '30px', borderRadius: '8px' }}></div>
                  <div style={{ flex: 1 }}>
                    <div className="skel" style={{ height: '12px', width: '80%', marginBottom: '6px' }}></div>
                    <div className="skel" style={{ height: '10px', width: '40%' }}></div>
                  </div>
                </div>
              ))}
            </div>
            <div className="panel" style={{ padding: '16px' }}>
              <div className="skel" style={{ height: '14px', width: '50%', marginBottom: '24px' }}></div>
              <div className="skel" style={{ height: '150px', width: '150px', borderRadius: '50%', margin: '0 auto' }}></div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
