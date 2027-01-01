import { useState } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { FileText, Table as TableIcon } from 'lucide-react';

export function cleanCsvText(text: string): string {
  let cleaned = text.trim();
  // Strip leading ```csv or ```text or ```
  if (cleaned.startsWith('```')) {
    cleaned = cleaned.replace(/^```[a-zA-Z]*\r?\n?/, '');
  }
  // Strip trailing ```
  if (cleaned.endsWith('```')) {
    cleaned = cleaned.replace(/\r?\n?```$/, '');
  }
  return cleaned.trim();
}

export function parseCsvLines(rawText: string): string[][] {
  const csvText = cleanCsvText(rawText);
  const rows: string[][] = [];
  let row: string[] = [];
  let cell = '';
  let inQuotes = false;

  for (let i = 0; i < csvText.length; i++) {
    const ch = csvText[i];
    const next = csvText[i + 1];

    if (inQuotes) {
      if (ch === '"') {
        if (next === '"') {
          cell += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
    } else {
      if (ch === '"') {
        inQuotes = true;
      } else if (ch === ',') {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\r') {
        // ignore CR
      } else if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c !== '') && !row[0]?.startsWith('```')) {
          rows.push(row);
        }
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
  }
  if (cell !== '' || row.length > 0) {
    row.push(cell.trim());
    if (row.some((c) => c !== '') && !row[0]?.startsWith('```')) {
      rows.push(row);
    }
  }
  return rows;
}

type CsvFilePreviewProps = {
  csvText: string;
};

export function CsvFilePreview({ csvText }: CsvFilePreviewProps) {
  const [viewMode, setViewMode] = useState<'table' | 'raw'>('table');
  const cleanedText = cleanCsvText(csvText);
  const rows = parseCsvLines(cleanedText);

  if (rows.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-sm text-muted-foreground">
        Empty CSV File
      </div>
    );
  }

  // Detect multi-section format (e.g. invoice CSVs with 1st column as SECTION)
  const isSectionFormat =
    (rows[0][0]?.toUpperCase() === 'SECTION' && rows[0][1]?.toUpperCase() === 'FIELD') ||
    rows.some(
      (r) =>
        r[0] === 'Invoice Header' ||
        r[0] === 'Line Item Details' ||
        r[0] === 'GST Class Summary' ||
        r[0] === 'Invoice Summary',
    );

  return (
    <div className="flex h-full flex-col bg-background">
      <div className="flex items-center justify-between border-b px-4 py-2 bg-muted/30 shrink-0">
        <span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
          CSV File Preview
        </span>
        <div className="flex items-center gap-1 rounded-lg border bg-background p-0.5">
          <Button
            type="button"
            variant={viewMode === 'table' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2.5 text-xs gap-1.5"
            onClick={() => setViewMode('table')}
          >
            <TableIcon className="h-3.5 w-3.5" />
            Formatted View
          </Button>
          <Button
            type="button"
            variant={viewMode === 'raw' ? 'secondary' : 'ghost'}
            size="sm"
            className="h-7 px-2.5 text-xs gap-1.5"
            onClick={() => setViewMode('raw')}
          >
            <FileText className="h-3.5 w-3.5" />
            Raw Text
          </Button>
        </div>
      </div>

      <div className="csv-preview-scroll min-h-0 flex-1 overflow-auto p-4">
        {viewMode === 'raw' ? (
          <pre className="font-mono text-xs text-foreground bg-muted/40 p-4 rounded-md overflow-x-auto whitespace-pre-wrap leading-relaxed border">
            {cleanedText}
          </pre>
        ) : isSectionFormat ? (
          <SectionedCsvView rows={rows} />
        ) : (
          <StandardCsvTable rows={rows} />
        )}
      </div>
    </div>
  );
}

function SectionedCsvView({ rows }: { rows: string[][] }) {
  // Filter out header definition row ["SECTION", "FIELD", "VALUE"] if present
  const contentRows =
    rows[0][0]?.toUpperCase() === 'SECTION' && rows[0][1]?.toUpperCase() === 'FIELD'
      ? rows.slice(1)
      : rows;

  // Group rows by section name (first column), ignoring empty/code-block sections
  const sections: { name: string; rows: string[][] }[] = [];
  let currentSecName = '';
  let currentSecRows: string[][] = [];

  for (const r of contentRows) {
    const sec = r[0] || 'General';
    if (sec.startsWith('```')) continue;

    if (sec !== currentSecName) {
      if (currentSecRows.length > 0 && currentSecName && !currentSecName.startsWith('```')) {
        sections.push({ name: currentSecName, rows: currentSecRows });
      }
      currentSecName = sec;
      currentSecRows = [r];
    } else {
      currentSecRows.push(r);
    }
  }
  if (currentSecRows.length > 0 && currentSecName && !currentSecName.startsWith('```')) {
    sections.push({ name: currentSecName, rows: currentSecRows });
  }

  return (
    <div className="space-y-6 pb-6">
      {sections.map((sec, idx) => {
        const innerRows = sec.rows.map((r) => r.slice(1));
        // Check if section contains key-value pairs (all inner rows have <= 2 columns)
        const isKeyValue = innerRows.every((r) => r.length <= 2);

        return (
          <div key={idx} className="rounded-lg border border-border bg-card shadow-sm overflow-hidden">
            <div className="border-b bg-muted/50 px-4 py-2.5 font-semibold text-sm text-foreground flex items-center justify-between">
              <span>{sec.name}</span>
            </div>

            {isKeyValue ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 p-4 bg-card">
                {innerRows.map((r, i) => {
                  const key = r[0];
                  const val = r[1] || '—';
                  if (!key && !val) return null;
                  const isHighlight =
                    key?.toUpperCase().includes('GRAND TOTAL') || key?.toUpperCase().includes('NET AMOUNT');
                  return (
                    <div
                      key={i}
                      className={cn(
                        'flex flex-col justify-between rounded-md border p-2.5 text-xs transition-colors',
                        isHighlight
                          ? 'border-emerald-500/40 bg-emerald-500/5 dark:bg-emerald-950/20'
                          : 'border-border/60 bg-muted/20',
                      )}
                    >
                      <span className="text-[11px] font-medium text-muted-foreground uppercase tracking-wide">
                        {key}
                      </span>
                      <span
                        className={cn(
                          'mt-1 font-semibold text-foreground break-words text-sm',
                          isHighlight && 'text-emerald-600 dark:text-emerald-400 font-bold text-base',
                        )}
                      >
                        {val || '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            ) : (
              <div className="w-full">
                <Table containerClassName="csv-preview-scroll w-full overflow-x-auto">
                  <TableHeader>
                    <TableRow className="bg-muted/40">
                      {innerRows[0].map((h, i) => (
                        <TableHead key={i} className="text-xs font-semibold whitespace-nowrap px-3 py-2.5">
                          {h}
                        </TableHead>
                      ))}
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {innerRows.slice(1).map((row, rIdx) => (
                      <TableRow key={rIdx} className="hover:bg-muted/30">
                        {row.map((cell, cIdx) => {
                          const isNumeric = /^-?\d+(\.\d+)?%?$/.test(cell.replace(/,/g, ''));
                          return (
                            <TableCell
                              key={cIdx}
                              className={cn(
                                'text-xs whitespace-nowrap px-3 py-2.5',
                                isNumeric && 'text-right tabular-nums font-mono',
                              )}
                            >
                              {cell || '—'}
                            </TableCell>
                          );
                        })}
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

function StandardCsvTable({ rows }: { rows: string[][] }) {
  const header = rows[0];
  const dataRows = rows.slice(1);

  return (
    <div className="rounded-lg border border-border bg-card shadow-sm overflow-hidden pb-4">
      <div className="w-full">
        <Table containerClassName="csv-preview-scroll w-full overflow-x-auto">
          <TableHeader>
            <TableRow className="bg-muted/50">
              <TableHead className="w-12 text-center text-xs font-semibold">#</TableHead>
              {header.map((h, i) => (
                <TableHead key={i} className="text-xs font-semibold whitespace-nowrap px-3 py-2.5">
                  {h || `Column ${i + 1}`}
                </TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {dataRows.map((r, rIdx) => (
              <TableRow key={rIdx} className="hover:bg-muted/30">
                <TableCell className="w-12 text-center text-xs text-muted-foreground font-mono">
                  {rIdx + 1}
                </TableCell>
                {r.map((cell, cIdx) => {
                  const isNumeric = /^-?\d+(\.\d+)?%?$/.test(cell.replace(/,/g, ''));
                  return (
                    <TableCell
                      key={cIdx}
                      className={cn(
                        'text-xs whitespace-nowrap px-3 py-2.5',
                        isNumeric && 'text-right tabular-nums font-mono',
                      )}
                    >
                      {cell || '—'}
                    </TableCell>
                  );
                })}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
