'use strict';
// ═══════════════════════════════════════════════════════════
//  utils/pdf-report.js
//  B-2: PDF generation for the teacher session report.
//  Uses pdfkit. Called by GET /api/sessions/:id/report.pdf
//  Writes directly to the response stream — no temp files.
// ═══════════════════════════════════════════════════════════

const FAIL_LABELS = {
  qr_expired:                     'QR Expired',
  nonce_invalid:                  'Nonce Invalid',
  window_closed:                  'Late Scan',
  device_conflict:                'Device Conflict',
  dispute_blocked_device_conflict:'Dispute — Shared Device',
  hmac_invalid:                   'Tampered Token',
  already_present:                'Duplicate Scan',
  network_timeout:                'Network Timeout',
  feedback_required:              'Feedback Not Submitted',
  session_not_found:              'Session Not Found',
  session_mismatch:               'Session Mismatch',
};

function label(code) {
  return FAIL_LABELS[code] || (code.startsWith('override:') ? 'Override' : code);
}

function fmt(epochSecs) {
  if (!epochSecs) return '—';
  return new Date(epochSecs * 1000).toLocaleString('en-IN', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit', hour12: false,
  });
}

/**
 * Stream a PDF report to the HTTP response.
 * @param {object} reportData   — from assembleReport()
 * @param {object} sessionRow   — from stmts.getSessionById
 * @param {object} res          — Express response object
 */
function generatePdfReport(reportData, sessionRow, res) {
  let PDFDocument;
  try {
    PDFDocument = require('pdfkit');
  } catch {
    res.status(500).json({ error: 'PDF generation unavailable — install pdfkit' });
    return;
  }

  const doc = new PDFDocument({ margin: 50, size: 'A4', bufferPages: true });
  res.setHeader('Content-Type', 'application/pdf');
  res.setHeader('Content-Disposition',
    `attachment; filename="attendx-report-${sessionRow.id}.pdf"`);
  doc.pipe(res);

  const W   = 495; // usable width (595 - 2×50)
  const COL = '#0f172a';
  const MUT = '#64748b';
  const GRN = '#16a34a';
  const RED = '#dc2626';
  const BLU = '#2563eb';
  const YEL = '#d97706';

  // ── Header ────────────────────────────────────────────────
  doc.fontSize(22).font('Helvetica-Bold').fillColor(COL)
     .text('AttendX — Session Report', { align: 'center' });
  doc.moveDown(0.4);
  doc.fontSize(11).font('Helvetica').fillColor(MUT)
     .text(`${sessionRow.class_name} · ${sessionRow.subject}`, { align: 'center' });
  doc.fontSize(9).fillColor(MUT)
     .text(`Session ID: ${sessionRow.id}   |   Date: ${fmt(sessionRow.started_at)}`, { align: 'center' });
  doc.moveDown(1.2);

  // ── KPI row ───────────────────────────────────────────────
  const kpis = [
    { label: 'Success Rate', value: `${reportData.successRate}%`,
      color: reportData.successRate >= 90 ? GRN : reportData.successRate >= 70 ? YEL : RED },
    { label: 'Total Scans',  value: String(reportData.totalAttempts), color: BLU },
    { label: 'Present',      value: String(reportData.successes),      color: GRN },
    { label: 'Failed Scans', value: String(reportData.failures),       color: RED },
  ];
  const kpiW = W / kpis.length;
  const kpiY = doc.y;
  kpis.forEach((k, i) => {
    const x = 50 + i * kpiW;
    doc.save()
       .rect(x + 4, kpiY, kpiW - 8, 52).fillColor('#f8faff').fill()
       .restore();
    doc.fontSize(20).font('Helvetica-Bold').fillColor(k.color)
       .text(k.value, x + 4, kpiY + 8, { width: kpiW - 8, align: 'center' });
    doc.fontSize(8).font('Helvetica').fillColor(MUT)
       .text(k.label.toUpperCase(), x + 4, kpiY + 34, { width: kpiW - 8, align: 'center', characterSpacing: 0.8 });
  });
  doc.y = kpiY + 60;
  doc.moveDown(0.8);

  // ── Section helper ────────────────────────────────────────
  function sectionTitle(title) {
    doc.moveDown(0.4)
       .fontSize(10).font('Helvetica-Bold').fillColor(MUT)
       .text(title.toUpperCase(), { characterSpacing: 1.2 });
    doc.moveTo(50, doc.y + 2).lineTo(545, doc.y + 2)
       .strokeColor('#e2e8f0').lineWidth(0.5).stroke();
    doc.moveDown(0.5);
  }

  // ── Failure breakdown ─────────────────────────────────────
  const failEntries = Object.entries(reportData.failTypes || {})
    .sort((a, b) => b[1] - a[1]);

  if (failEntries.length) {
    sectionTitle('Failure Breakdown');
    const maxCount = failEntries[0]?.[1] || 1;
    failEntries.forEach(([code, count]) => {
      const barW = Math.round((count / maxCount) * (W - 130));
      doc.fontSize(9).font('Helvetica').fillColor(COL)
         .text(label(code), 50, doc.y, { width: 130, continued: false });
      const barY = doc.y - 11;
      doc.save()
         .rect(185, barY, barW, 8).fillColor(RED).fillOpacity(0.65).fill()
         .restore();
      doc.fontSize(9).font('Helvetica').fillColor(RED)
         .text(String(count), 185 + barW + 6, barY);
      doc.moveDown(0.3);
    });
    doc.moveDown(0.4);
  }

  // ── Anomalies ─────────────────────────────────────────────
  if ((reportData.anomalies || []).length) {
    sectionTitle('Anomaly Flags');
    (reportData.anomalies || []).forEach(a => {
      const icon = a.type === 'warn' ? '⚠' : '✓';
      const col  = a.type === 'warn' ? YEL : GRN;
      doc.fontSize(9).font('Helvetica-Bold').fillColor(col)
         .text(`${icon}  ${a.title}`, { continued: false });
      doc.fontSize(9).font('Helvetica').fillColor(MUT)
         .text(`   ${a.desc}`, { indent: 12 });
      doc.moveDown(0.2);
    });
    doc.moveDown(0.4);
  }

  // ── Recommendations ───────────────────────────────────────
  if ((reportData.recommendations || []).length) {
    sectionTitle('Recommendations');
    (reportData.recommendations || []).forEach((r, i) => {
      doc.fontSize(9).font('Helvetica').fillColor(COL)
         .text(`${i + 1}.  ${r}`, { indent: 6 });
      doc.moveDown(0.2);
    });
    doc.moveDown(0.4);
  }

  // ── Faculty Advisor grouping ───────────────────────────────
  if ((reportData.advisorGroups || []).length) {
    sectionTitle('Absent Students by Faculty Advisor');
    (reportData.advisorGroups || []).forEach(g => {
      doc.fontSize(9).font('Helvetica-Bold').fillColor(BLU)
         .text(g.advisorName);
      const names = (g.absentStudents || [])
        .map(s => `#${s.roll} ${s.name}${s.sic ? ` (${s.sic})` : ''}`)
        .join(', ');
      doc.fontSize(9).font('Helvetica').fillColor(names ? RED : GRN)
         .text(names || 'All present', { indent: 12 });
      doc.moveDown(0.3);
    });
    doc.moveDown(0.4);
  }

  // ── Per-student table ─────────────────────────────────────
  sectionTitle('Per-Student Detail');

  // Table header
  const cols = { roll: 50, name: 90, status: 280, attempts: 360, issues: 410 };
  doc.fontSize(8).font('Helvetica-Bold').fillColor(MUT)
     .text('ROLL',     cols.roll,    doc.y, { width: 36, continued: true })
     .text('NAME',     cols.name,    doc.y, { width: 186, continued: true })
     .text('STATUS',   cols.status,  doc.y, { width: 76, continued: true })
     .text('TRIES',    cols.attempts,doc.y, { width: 46, continued: true })
     .text('ISSUES',   cols.issues,  doc.y, { width: 130 });
  doc.moveDown(0.3);
  doc.moveTo(50, doc.y).lineTo(545, doc.y).strokeColor('#e2e8f0').lineWidth(0.5).stroke();
  doc.moveDown(0.3);

  (reportData.perStudent || []).forEach(s => {
    if (doc.y > 760) { doc.addPage(); doc.moveDown(1); }
    const col  = s.present ? GRN : RED;
    const stat = s.present ? 'Present' : 'Absent';
    const rowY = doc.y;
    doc.fontSize(8).font('Helvetica-Bold').fillColor(col)
       .text(String(s.roll), cols.roll, rowY, { width: 36, continued: true });
    doc.font('Helvetica').fillColor(COL)
       .text(s.name, cols.name, rowY, { width: 186, continued: true });
    doc.fillColor(col)
       .text(stat, cols.status, rowY, { width: 76, continued: true });
    doc.fillColor(MUT)
       .text(String(s.attempts), cols.attempts, rowY, { width: 46, continued: true })
       .text(s.failures.slice(-2).map(f => label(f)).join(', ') || '—', cols.issues, rowY, { width: 130 });
    doc.moveDown(0.35);
  });

  // ── Footer (page numbers) ─────────────────────────────────
  const totalPages = doc.bufferedPageRange().count;
  for (let i = 0; i < totalPages; i++) {
    doc.switchToPage(i);
    doc.fontSize(7).font('Helvetica').fillColor(MUT)
       .text(`AttendX  ·  ${sessionRow.id}  ·  Page ${i + 1} of ${totalPages}`,
             50, 820, { width: W, align: 'center' });
  }

  doc.end();
}

module.exports = { generatePdfReport };
