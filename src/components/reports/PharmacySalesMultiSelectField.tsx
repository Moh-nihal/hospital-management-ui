import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';

const DEBOUNCE_MS = 300;

function splitCommaJoined(raw: string): string[] {
  return raw.split(',').map((s) => s.trim()).filter(Boolean);
}

function truncateMiddle(s: string, max = 14): string {
  if (s.length <= max) return s;
  const inner = max - 3;
  const left = Math.floor(inner / 2);
  const right = Math.ceil(inner / 2);
  return `${s.slice(0, left)}...${s.slice(-right)}`;
}

export type SuggestionOption = { label: string; value: string; gdid?: string; patientGdid?: string };

export type PharmacySalesMultiSelectFieldProps = {
  label: string;
  /** Comma-separated applied values (or single value when singleSelect=true). */
  value: string;
  onChange: (commaJoined: string) => void;
  onSelectOption?: (option: SuggestionOption) => void;
  fetchSuggestions: (
    query: string,
    signal: AbortSignal,
  ) => Promise<{ names: (string | SuggestionOption)[]; error?: string }>;
  placeholder?: string;
  /** When true, Enter adds the current input as a chip (useful if suggestions API is empty). */
  allowFreeTextCommit?: boolean;
  /** When true, opening/focusing the field fetches and shows suggestions even with an empty query. */
  showSuggestionsOnFocus?: boolean;
  /** When true, allows only a single value. Selecting or typing replaces the existing selection. */
  singleSelect?: boolean;
  /** Optional custom display formatter for selected values/chips. */
  formatSelectedLabel?: (value: string) => string;
  /** Optional mapping for free-text or typed inputs to underlying values. */
  mapFreeTextToValue?: (text: string) => string;
};

export function PharmacySalesMultiSelectField({
  label,
  value,
  onChange,
  onSelectOption,
  fetchSuggestions,
  placeholder = 'Type to search…',
  allowFreeTextCommit = false,
  showSuggestionsOnFocus = false,
  singleSelect = false,
  formatSelectedLabel,
  mapFreeTextToValue,
}: PharmacySalesMultiSelectFieldProps) {
  const selected = useMemo(() => {
    if (singleSelect) {
      const trimmed = value.trim();
      return trimmed ? [trimmed] : [];
    }
    return splitCommaJoined(value);
  }, [value, singleSelect]);

  const selectedLower = useMemo(() => new Set(selected.map((s) => s.toLowerCase())), [selected]);

  const [inputValue, setInputValue] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [suggestions, setSuggestions] = useState<(string | SuggestionOption)[]>([]);
  const [loading, setLoading] = useState(false);
  const [panelOpen, setPanelOpen] = useState(false);
  const [isFocused, setIsFocused] = useState(false);

  const containerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId();

  useEffect(() => {
    if (!value) {
      setInputValue('');
    } else if (singleSelect && !isFocused) {
      setInputValue(value);
    }
  }, [value, singleSelect, isFocused]);

  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => window.clearTimeout(t);
  }, [inputValue]);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setPanelOpen(false);
      }
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    const shouldFetchEmptyQuery = showSuggestionsOnFocus && panelOpen && inputValue.trim().length === 0;
    if (!debouncedQuery && !shouldFetchEmptyQuery) {
      setSuggestions([]);
      setLoading(false);
      return;
    }

    const ac = new AbortController();
    setLoading(true);
    setSuggestions([]);

    void (async () => {
      try {
        const query = shouldFetchEmptyQuery ? '' : debouncedQuery;
        const { names } = await fetchSuggestions(query, ac.signal);
        if (!ac.signal.aborted) {
          setSuggestions(names);
        }
      } finally {
        if (!ac.signal.aborted) {
          setLoading(false);
        }
      }
    })();

    return () => ac.abort();
  }, [debouncedQuery, fetchSuggestions, inputValue, panelOpen, showSuggestionsOnFocus]);

  const visibleSuggestions = useMemo(
    () => suggestions.filter((n) => {
      if (singleSelect) return true;
      const val = typeof n === 'string' ? n : n.value;
      return !selectedLower.has(val.trim().toLowerCase());
    }),
    [suggestions, selectedLower, singleSelect],
  );

  /** Avoid a nested scrollbar when only a few suggestions fit without scrolling. */
  const suggestionListScrolls = visibleSuggestions.length > 8;

  const showPanel =
    panelOpen &&
    (debouncedQuery.length > 0 || (showSuggestionsOnFocus && inputValue.trim().length === 0)) &&
    (loading || visibleSuggestions.length > 0 || (!loading && suggestions.length === 0));

  const addName = (name: string) => {
    let t = name.trim();
    if (!t) return;
    if (mapFreeTextToValue) {
      t = mapFreeTextToValue(t);
    }
    if (singleSelect) {
      onChange(t);
      setInputValue(t);
      setPanelOpen(false);
      return;
    }
    if (selectedLower.has(t.toLowerCase())) return;
    const next = [...selected, t];
    onChange(next.join(','));
    setInputValue('');
    setPanelOpen(true);
    // Keep keyboard flow: user can keep selecting without clicking input again.
    window.requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
  };

  const removeName = (name: string) => {
    if (singleSelect) {
      onChange('');
      setInputValue('');
      window.requestAnimationFrame(() => {
        inputRef.current?.focus();
      });
      return;
    }
    onChange(selected.filter((s) => s !== name).join(','));
  };

  if (singleSelect) {
    const rawVal = value || inputValue;
    const formattedVal = formatSelectedLabel ? formatSelectedLabel(rawVal) : rawVal;
    const displayVal = isFocused ? inputValue : formattedVal;
    const hasValue = Boolean(value || inputValue);

    return (
      <div
        ref={containerRef}
        className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-start gap-3 py-3')}
      >
        <span className="min-w-0 pt-2 text-sm font-medium text-foreground">{label}</span>
        <div className="relative min-w-0">
          <div
            className={cn(
              'flex min-h-[2.25rem] items-center rounded-md border border-border bg-[hsl(var(--ip-admission-bg))]/35 px-2.5 py-1.5',
              'focus-within:ring-1 focus-within:ring-ring',
            )}
          >
            <input
              ref={inputRef}
              type="text"
              value={displayVal}
              placeholder={placeholder}
              autoComplete="off"
              aria-expanded={panelOpen}
              aria-controls={showPanel ? listId : undefined}
              aria-autocomplete="list"
              className="min-w-0 flex-1 border-0 bg-transparent py-0 text-sm outline-none placeholder:text-muted-foreground/80"
              onFocus={(e) => {
                setIsFocused(true);
                setInputValue(value);
                e.target.select();
                setPanelOpen(true);
              }}
              onBlur={() => {
                setIsFocused(false);
                if (allowFreeTextCommit && inputValue.trim()) {
                  onChange(inputValue.trim());
                } else if (!inputValue.trim() && value) {
                  onChange('');
                }
              }}
              onChange={(e) => {
                const newVal = e.target.value;
                setInputValue(newVal);
                if (!newVal.trim()) {
                  onChange('');
                }
                setPanelOpen(true);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setPanelOpen(false);
                  return;
                }
                if (e.key === 'Enter') {
                  e.preventDefault();
                  const q = inputValue.trim();
                  if (q) {
                    onChange(q);
                    setInputValue(q);
                    setPanelOpen(false);
                    inputRef.current?.blur();
                  }
                }
              }}
            />
            {hasValue ? (
              <button
                type="button"
                className="ml-1 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground cursor-pointer transition-colors"
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onClick={(e) => {
                  e.stopPropagation();
                  onChange('');
                  setInputValue('');
                  setPanelOpen(false);
                  inputRef.current?.focus();
                }}
                aria-label={`Clear ${label}`}
              >
                <X className="h-3.5 w-3.5 shrink-0" />
              </button>
            ) : null}
          </div>

          {showPanel ? (
            <ul
              id={listId}
              role="listbox"
              className={cn(
                'absolute left-0 right-0 top-full z-[100] mt-1 rounded-md border border-border bg-popover py-1 text-sm shadow-md',
                suggestionListScrolls
                  ? 'max-h-[min(50vh,280px)] overflow-y-auto overflow-x-hidden'
                  : 'max-h-none overflow-visible',
              )}
            >
              {loading ? (
                <li className="px-3 py-2 text-muted-foreground">Loading…</li>
              ) : visibleSuggestions.length === 0 ? (
                <li className="px-3 py-2 text-muted-foreground">No matches</li>
              ) : (
                visibleSuggestions.map((item, idx) => {
                  const labelStr = typeof item === 'string' ? item : item.label;
                  const valStr = typeof item === 'string' ? item : item.value;
                  return (
                    <li key={`${valStr}-${idx}`} role="option">
                      <button
                        type="button"
                        title={labelStr}
                        className="w-full break-all px-3 py-2 text-left hover:bg-muted"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => {
                          onChange(valStr);
                          setInputValue(valStr);
                          if (typeof item === 'object') {
                            onSelectOption?.(item);
                          } else {
                            onSelectOption?.({ label: item, value: item });
                          }
                          setPanelOpen(false);
                        }}
                      >
                        {labelStr}
                      </button>
                    </li>
                  );
                })
              )}
            </ul>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className={cn('grid grid-cols-[minmax(140px,32%)_1fr] items-start gap-3 py-3')}
    >
      <span className="min-w-0 pt-2 text-sm font-medium text-foreground">{label}</span>
      <div className="relative min-w-0">
        <div
          className={cn(
            'flex min-h-[2.25rem] flex-wrap gap-1.5 rounded-md border border-border bg-[hsl(var(--ip-admission-bg))]/35 px-2 py-1.5',
            'focus-within:ring-1 focus-within:ring-ring',
          )}
        >
          {selected.map((name) => {
            const displayLabel = formatSelectedLabel ? formatSelectedLabel(name) : name;
            return (
              <span
                key={name}
                title={displayLabel}
                className="inline-flex max-w-full items-center gap-1 rounded border border-primary/35 bg-background px-2 py-0.5 text-xs text-foreground"
              >
                <span className="truncate">{truncateMiddle(displayLabel)}</span>
                <button
                  type="button"
                  className="rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground"
                  onClick={() => removeName(name)}
                  aria-label={`Remove ${displayLabel}`}
                >
                  <X className="h-3 w-3 shrink-0" />
                </button>
              </span>
            );
          })}
          <input
            ref={inputRef}
            type="text"
            value={inputValue}
            placeholder={selected.length === 0 ? placeholder : ''}
            autoComplete="off"
            aria-expanded={panelOpen}
            aria-controls={showPanel ? listId : undefined}
            aria-autocomplete="list"
            className="min-w-[8rem] flex-1 border-0 bg-transparent py-0.5 text-sm outline-none placeholder:text-muted-foreground/80"
            onChange={(e) => {
              const newVal = e.target.value;
              if (singleSelect && selected.length > 0) {
                onChange('');
              }
              setInputValue(newVal);
              setPanelOpen(true);
            }}
            onFocus={() => setPanelOpen(true)}
            onKeyDown={(e) => {
              if (e.key === 'Backspace' && inputValue === '' && selected.length > 0) {
                if (singleSelect) {
                  onChange('');
                } else {
                  removeName(selected[selected.length - 1]);
                }
                return;
              }
              if (!allowFreeTextCommit || e.key !== 'Enter') return;
              const q = inputValue.trim();
              if (!q) return;
              e.preventDefault();
              addName(q);
            }}
          />
        </div>

        {showPanel ? (
          <ul
            id={listId}
            role="listbox"
            className={cn(
              'absolute left-0 right-0 top-full z-[100] mt-1 rounded-md border border-border bg-popover py-1 text-sm shadow-md',
              suggestionListScrolls
                ? 'max-h-[min(50vh,280px)] overflow-y-auto overflow-x-hidden'
                : 'max-h-none overflow-visible',
            )}
          >
            {loading ? (
              <li className="px-3 py-2 text-muted-foreground">Loading…</li>
            ) : visibleSuggestions.length === 0 ? (
              <li className="px-3 py-2 text-muted-foreground">No matches</li>
            ) : (
              visibleSuggestions.map((item) => {
                const labelStr = typeof item === 'string' ? item : item.label;
                const valStr = typeof item === 'string' ? item : item.value;
                return (
                  <li key={valStr} role="option">
                    <button
                      type="button"
                      title={labelStr}
                      className="w-full break-all px-3 py-2 text-left hover:bg-muted"
                      onMouseDown={(e) => e.preventDefault()}
                      onClick={() => {
                        if (typeof item === 'object') {
                          onSelectOption?.(item);
                        } else {
                          onSelectOption?.({ label: item, value: item });
                        }
                        addName(valStr);
                      }}
                    >
                      {labelStr}
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        ) : null}
      </div>
    </div>
  );
}

export default PharmacySalesMultiSelectField;
