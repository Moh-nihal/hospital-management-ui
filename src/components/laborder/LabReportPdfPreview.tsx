import React, { useEffect, useRef, useState, useCallback } from 'react';
import { X, Printer, ZoomIn, ZoomOut, RotateCcw } from 'lucide-react';

interface LabReportPdfPreviewProps {
  isOpen: boolean;
  onOpenChange: (open: boolean) => void;
  htmlContent: string | null;
  title?: string;
}

/** Wraps the bare lab report HTML in a full self-contained document. */
function buildSrcDoc(html: string, zoom: number): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8"/>
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Lab Report</title>
  <style>
    * { box-sizing: border-box; }
    html, body {
      margin: 0; padding: 0;
      background: #3a3a3a;
      font-family: Arial, Helvetica, sans-serif;
      color: #1A1A1A;
    }
    .page-stage {
      display: flex;
      flex-direction: column;
      align-items: center;
      padding: 32px 24px 48px;
      min-height: 100vh;
    }
    .a4-page {
      width: 210mm;
      max-width: 100%;
      background: #fff;
      color: #000;
      box-shadow: 0 12px 40px rgba(0,0,0,0.45);
      border: 1px solid #2a2a2a;
      padding: 0;
      transform-origin: top center;
      transform: scale(${zoom / 100});
      margin-bottom: ${zoom < 100 ? (210 * (zoom / 100 - 1)) : 0}mm;
    }
    /* Preserve the inline styles from the server HTML */
    table { border-collapse: collapse; }
    /* Column header underline */
    .section-title th {
      border-bottom: 1px solid #ccc;
      padding: 8px 4px;
      font-size: 11px;
      font-weight: 700;
      text-transform: uppercase;
      letter-spacing: 0.05em;
    }
    .master-table th { text-align: left; }
    .inline-result p { display: inline; margin: 0; padding: 0; }
    /* Print: remove viewer chrome, use native A4 layout */
    @page {
      size: A4;
      /* margin:0 removes the browser's own page headers/footers
         (URL, date, "Page X of Y" link at bottom of each page).
         The report's internal padding provides the visual margins. */
      margin: 0;
    }
    @media print {
      html, body {
        background: #fff !important;
        margin: 0 !important;
        padding: 0 !important;
      }
      /* Remove the dark viewer wrapper */
      .page-stage {
        display: block !important;
        padding: 0 !important;
        background: #fff !important;
      }
      .a4-page {
        transform: none !important;
        box-shadow: none !important;
        border: none !important;
        width: 100% !important;
        max-width: 100% !important;
        margin: 0 !important;
      }
      /* Repeat table header on every printed page */
      thead, thead.print-header {
        display: table-header-group !important;
      }
      /* Repeat table footer (signature) on every printed page */
      tfoot, tfoot.print-footer {
        display: table-footer-group !important;
      }
      table {
        width: 100% !important;
        border-collapse: collapse !important;
      }
      /* Avoid page-breaking inside a data row */
      tr, td, th {
        page-break-inside: avoid;
      }
      .section-title { page-break-after: avoid; }
      /* Suppress any URL that browsers append after <a> tags in print mode */
      a::after, a[href]::after {
        content: "" !important;
        display: none !important;
      }
      /* Hide any page-counter elements embedded in the HTML */
      .page-counter, .print-page-num, [class*="pageNum"], [class*="page-num"] {
        display: none !important;
      }
    }
  </style>
</head>
<body>
  <div class="page-stage">
    <div class="a4-page">
      ${html}
    </div>
  </div>
</body>
</html>`;
}

const ZOOM_STEP = 10;
const ZOOM_MIN = 50;
const ZOOM_MAX = 150;
const ZOOM_DEFAULT = 100;

const LabReportPdfPreview: React.FC<LabReportPdfPreviewProps> = ({
  isOpen,
  onOpenChange,
  htmlContent,
  title = 'Lab Report',
}) => {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [zoom, setZoom] = useState(ZOOM_DEFAULT);

  // Reset zoom when report changes
  useEffect(() => {
    if (isOpen) {
      setZoom(ZOOM_DEFAULT);
    }
  }, [isOpen, htmlContent]);

  const srcDoc = htmlContent ? buildSrcDoc(htmlContent, zoom) : '';

  const handlePrint = useCallback(() => {
    if (!iframeRef.current?.contentWindow) return;
    iframeRef.current.contentWindow.focus();
    iframeRef.current.contentWindow.print();
  }, []);

  const handleZoomIn = () => setZoom(z => Math.min(ZOOM_MAX, z + ZOOM_STEP));
  const handleZoomOut = () => setZoom(z => Math.max(ZOOM_MIN, z - ZOOM_STEP));
  const handleZoomReset = () => setZoom(ZOOM_DEFAULT);

  // Keyboard shortcuts
  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
      if ((e.ctrlKey || e.metaKey) && e.key === 'p') {
        e.preventDefault();
        handlePrint();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === '=') { e.preventDefault(); handleZoomIn(); }
      if ((e.ctrlKey || e.metaKey) && e.key === '-') { e.preventDefault(); handleZoomOut(); }
      if ((e.ctrlKey || e.metaKey) && e.key === '0') { e.preventDefault(); handleZoomReset(); }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onOpenChange, handlePrint]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex flex-col"
      style={{ background: 'rgba(10,10,10,0.85)', backdropFilter: 'blur(4px)' }}
    >
      {/* ── Top Toolbar ── */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0 20px',
          height: 52,
          background: '#1e1e1e',
          borderBottom: '1px solid #333',
          flexShrink: 0,
          gap: 16,
        }}
      >
        {/* Left: traffic-light dots + title */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#ef4444', flexShrink: 0 }} />
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#f59e0b', flexShrink: 0 }} />
          <div style={{ width: 12, height: 12, borderRadius: '50%', background: '#22c55e', flexShrink: 0 }} />
          <span
            style={{
              marginLeft: 12,
              color: '#e2e8f0',
              fontSize: 13,
              fontWeight: 600,
              fontFamily: 'system-ui, sans-serif',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
            }}
          >
            {title}
          </span>
        </div>

        {/* Center: zoom controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <ToolbarBtn onClick={handleZoomOut} disabled={zoom <= ZOOM_MIN} title="Zoom out (Ctrl -)">
            <ZoomOut size={15} />
          </ToolbarBtn>

          <button
            onClick={handleZoomReset}
            title="Reset zoom (Ctrl 0)"
            style={{
              minWidth: 52, height: 30,
              background: '#2a2a2a', border: '1px solid #444', borderRadius: 6,
              color: '#cbd5e1', fontSize: 12, fontWeight: 700, fontFamily: 'system-ui, sans-serif',
              cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              transition: 'background 0.15s',
            }}
            onMouseEnter={e => ((e.currentTarget as HTMLElement).style.background = '#3a3a3a')}
            onMouseLeave={e => ((e.currentTarget as HTMLElement).style.background = '#2a2a2a')}
          >
            {zoom}%
          </button>

          <ToolbarBtn onClick={handleZoomIn} disabled={zoom >= ZOOM_MAX} title="Zoom in (Ctrl +)">
            <ZoomIn size={15} />
          </ToolbarBtn>

          <div style={{ width: 1, height: 20, background: '#444', margin: '0 4px' }} />

          <ToolbarBtn onClick={handleZoomReset} title="Reset zoom">
            <RotateCcw size={14} />
          </ToolbarBtn>
        </div>

        {/* Right: Print + Close */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <button
            onClick={handlePrint}
            title="Print (Ctrl P)"
            style={{
              display: 'flex', alignItems: 'center', gap: 6,
              padding: '0 14px', height: 32,
              background: '#2463eb', border: 'none', borderRadius: 6,
              color: '#fff', fontSize: 12, fontWeight: 700, fontFamily: 'system-ui, sans-serif',
              cursor: 'pointer', transition: 'background 0.15s, transform 0.1s',
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#1d4ed8'; (e.currentTarget as HTMLElement).style.transform = 'translateY(-1px)'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#2463eb'; (e.currentTarget as HTMLElement).style.transform = 'none'; }}
          >
            <Printer size={14} />
            Print
          </button>

          <button
            onClick={() => onOpenChange(false)}
            title="Close (Esc)"
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              width: 32, height: 32,
              background: '#2a2a2a', border: '1px solid #444', borderRadius: 6,
              color: '#94a3b8', cursor: 'pointer',
              transition: 'background 0.15s, color 0.15s',
            }}
            onMouseEnter={e => { (e.currentTarget as HTMLElement).style.background = '#ef4444'; (e.currentTarget as HTMLElement).style.color = '#fff'; }}
            onMouseLeave={e => { (e.currentTarget as HTMLElement).style.background = '#2a2a2a'; (e.currentTarget as HTMLElement).style.color = '#94a3b8'; }}
          >
            <X size={16} />
          </button>
        </div>
      </div>

      {/* ── PDF Viewer Body ── */}
      <div
        style={{
          flex: 1,
          overflow: 'hidden',
          background: '#3a3a3a',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {htmlContent ? (
          <iframe
            key={zoom}
            ref={iframeRef}
            srcDoc={srcDoc}
            title="Lab Report Preview"
            style={{
              width: '100%',
              height: '100%',
              border: 'none',
              display: 'block',
            }}
            sandbox="allow-same-origin allow-scripts allow-modals"
          />
        ) : (
          <div
            style={{
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              flex: 1, color: '#64748b', fontSize: 14, fontFamily: 'system-ui, sans-serif',
            }}
          >
            No report content available.
          </div>
        )}
      </div>

      {/* ── Bottom status bar ── */}
      <div
        style={{
          height: 28,
          background: '#1e1e1e',
          borderTop: '1px solid #333',
          display: 'flex',
          alignItems: 'center',
          padding: '0 20px',
          gap: 16,
          flexShrink: 0,
        }}
      >
        <KbdHint keys="Esc" label="close" />
        <KbdHint keys="Ctrl P" label="print" />
        <KbdHint keys="Ctrl +" label="zoom in" />
        <KbdHint keys="Ctrl -" label="zoom out" />
      </div>
    </div>
  );
};

const ToolbarBtn: React.FC<{
  onClick: () => void;
  disabled?: boolean;
  title?: string;
  children: React.ReactNode;
}> = ({ onClick, disabled, title, children }) => (
  <button
    onClick={onClick}
    disabled={disabled}
    title={title}
    style={{
      display: 'flex', alignItems: 'center', justifyContent: 'center',
      width: 30, height: 30,
      background: '#2a2a2a', border: '1px solid #444', borderRadius: 6,
      color: disabled ? '#4a5568' : '#cbd5e1',
      cursor: disabled ? 'not-allowed' : 'pointer',
      transition: 'background 0.15s, color 0.15s',
      opacity: disabled ? 0.5 : 1,
    }}
    onMouseEnter={e => { if (!disabled) (e.currentTarget as HTMLElement).style.background = '#3a3a3a'; }}
    onMouseLeave={e => { if (!disabled) (e.currentTarget as HTMLElement).style.background = '#2a2a2a'; }}
  >
    {children}
  </button>
);

const KbdHint: React.FC<{ keys: string; label: string }> = ({ keys, label }) => (
  <span style={{ color: '#64748b', fontSize: 11, fontFamily: 'system-ui, sans-serif', display: 'flex', alignItems: 'center', gap: 4 }}>
    <kbd style={{ background: '#2a2a2a', border: '1px solid #444', borderRadius: 3, padding: '1px 5px', color: '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}>
      {keys}
    </kbd>
    {label}
  </span>
);

export default LabReportPdfPreview;
