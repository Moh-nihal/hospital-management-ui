import { useCallback, useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useEditor, EditorContent, type Editor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import { Table, TableRow, TableCell, TableHeader } from '@tiptap/extension-table';
import Placeholder from '@tiptap/extension-placeholder';
import Underline from '@tiptap/extension-underline';
import { TextStyle } from '@tiptap/extension-text-style';
import { Color } from '@tiptap/extension-color';
import { TextAlign } from '@tiptap/extension-text-align';
import { FontFamily } from '@tiptap/extension-font-family';
import { Link } from '@tiptap/extension-link';
import { Image } from '@tiptap/extension-image';
import { Extension } from '@tiptap/core';
import { cn } from '@/lib/utils';
import {
  Bold,
  Italic,
  Underline as UnderlineIcon,
  Strikethrough,
  Heading1,
  Heading2,
  Heading3,
  List,
  ListOrdered,
  Quote,
  Minus,
  Table as TableIcon,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Link as LinkIcon,
  Link2Off,
  Image as ImageIcon,
  Indent as IndentIcon,
  Outdent as OutdentIcon,
  Baseline,
  Code,
  Paintbrush,
  Trash2,
} from 'lucide-react';

// ---------------------------------------------------------------------------
// Custom Extensions (Font Size & Indentation)
// ---------------------------------------------------------------------------

export const FontSize = Extension.create({
  name: 'fontSize',
  addOptions() {
    return {
      types: ['textStyle'],
    };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          fontSize: {
            default: null,
            parseHTML: (element) => element.style.fontSize?.replace(/['"]+/g, '') || null,
            renderHTML: (attributes) => {
              if (!attributes.fontSize) {
                return {};
              }
              return {
                style: `font-size: ${attributes.fontSize}`,
              };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      setFontSize: (fontSize: string) => ({ chain }) => {
        return chain()
          .setMark('textStyle', { fontSize })
          .run();
      },
      unsetFontSize: () => ({ chain }) => {
        return chain()
          .setMark('textStyle', { fontSize: null })
          .removeEmptyTextStyle()
          .run();
      },
    } as any;
  },
});

export const Indent = Extension.create({
  name: 'indent',
  addOptions() {
    return {
      types: ['paragraph', 'heading', 'listItem'],
      minIndent: 0,
      maxIndent: 10,
      indentSize: 24, // in px
    };
  },
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          indent: {
            default: 0,
            parseHTML: (element) => {
              const style = element.style.marginLeft || element.style.paddingLeft || '';
              const match = style.match(/^(\d+)px$/);
              return match ? Math.round(parseInt(match[1], 10) / this.options.indentSize) : 0;
            },
            renderHTML: (attributes) => {
              if (!attributes.indent) {
                return {};
              }
              return {
                style: `margin-left: ${attributes.indent * this.options.indentSize}px`,
              };
            },
          },
        },
      },
    ];
  },
  addCommands() {
    return {
      indent: () => ({ tr, state, dispatch }) => {
        const { selection } = state;
        tr = tr.setSelection(selection);
        state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
          if (this.options.types.includes(node.type.name)) {
            const currentIndent = node.attrs.indent || 0;
            const nextIndent = Math.min(currentIndent + 1, this.options.maxIndent);
            if (dispatch) {
              tr = tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: nextIndent,
              });
            }
          }
        });
        if (dispatch) {
          dispatch(tr);
        }
        return true;
      },
      outdent: () => ({ tr, state, dispatch }) => {
        const { selection } = state;
        tr = tr.setSelection(selection);
        state.doc.nodesBetween(selection.from, selection.to, (node, pos) => {
          if (this.options.types.includes(node.type.name)) {
            const currentIndent = node.attrs.indent || 0;
            const nextIndent = Math.max(currentIndent - 1, this.options.minIndent);
            if (dispatch) {
              tr = tr.setNodeMarkup(pos, undefined, {
                ...node.attrs,
                indent: nextIndent,
              });
            }
          }
        });
        if (dispatch) {
          dispatch(tr);
        }
        return true;
      },
    } as any;
  },
});

// ---------------------------------------------------------------------------
// Shared HTML utilities (kept from CKEditor era — still needed for legacy data)
// ---------------------------------------------------------------------------

/** Decode entity-encoded HTML from legacy saves so tables render in the editor. */
export function normalizeRichTextHtml(value: string): string {
  const trimmed = (value ?? '').trim();
  if (!trimmed) return '';
  if (!trimmed.includes('&lt;') && !trimmed.includes('&gt;') && !trimmed.includes('&amp;')) {
    return value;
  }
  const textarea = document.createElement('textarea');
  textarea.innerHTML = trimmed;
  return textarea.value;
}

export function isRichTextEmpty(value: string): boolean {
  const normalized = normalizeRichTextHtml(value).trim();
  if (!normalized) return true;
  const div = document.createElement('div');
  div.innerHTML = normalized;
  const text = (div.textContent ?? '').replace(/\u00a0/g, ' ').trim();
  return text.length === 0;
}

// ---------------------------------------------------------------------------
// Inactive Surface (unchanged)
// ---------------------------------------------------------------------------

type RichTextInactiveSurfaceProps = {
  id?: string;
  value: string;
  placeholder?: string;
  minHeight: number;
  disabled?: boolean;
  onActivate: () => void;
};

function shouldActivateFromKey(event: KeyboardEvent): boolean {
  if (event.key === 'Tab' || event.key === 'Escape' || event.metaKey || event.ctrlKey || event.altKey) {
    return false;
  }
  return event.key.length === 1 || event.key === 'Enter';
}

/** Compact preview shown until the user focuses or starts typing. */
function RichTextInactiveSurface({
  id,
  value,
  placeholder,
  minHeight,
  disabled = false,
  onActivate,
}: RichTextInactiveSurfaceProps) {
  const normalized = normalizeRichTextHtml(value);
  const empty = isRichTextEmpty(normalized);

  return (
    <div
      id={id}
      role="textbox"
      aria-multiline
      tabIndex={disabled ? -1 : 0}
      aria-disabled={disabled || undefined}
      aria-placeholder={empty ? placeholder : undefined}
      className={cn(
        'rich-text-html-fallback w-full cursor-text overflow-auto px-3 py-2 text-sm text-foreground outline-none',
        'focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2',
        disabled && 'cursor-not-allowed opacity-60',
        empty && 'text-muted-foreground',
      )}
      style={{ minHeight }}
      onMouseDown={(e) => {
        if (disabled) return;
        e.preventDefault();
        onActivate();
      }}
      onFocus={() => {
        if (!disabled) onActivate();
      }}
      onKeyDown={(e) => {
        if (disabled || !shouldActivateFromKey(e)) return;
        e.preventDefault();
        onActivate();
      }}
    >
      {empty ? (placeholder ?? 'Click to edit…') : (
        <div dangerouslySetInnerHTML={{ __html: normalized }} />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Toolbar
// ---------------------------------------------------------------------------

type ToolbarButtonProps = {
  onClick: () => void;
  isActive?: boolean;
  disabled?: boolean;
  title: string;
  children: React.ReactNode;
};

function ToolbarButton({ onClick, isActive, disabled, title, children }: ToolbarButtonProps) {
  return (
    <button
      type="button"
      title={title}
      disabled={disabled}
      onMouseDown={(e) => {
        // Prevent editor blur when clicking toolbar
        e.preventDefault();
        onClick();
      }}
      className={cn(
        'inline-flex items-center justify-center rounded p-1.5 text-xs font-medium transition-colors',
        'hover:bg-accent hover:text-accent-foreground',
        'disabled:pointer-events-none disabled:opacity-40',
        isActive && 'bg-accent text-accent-foreground shadow-sm',
        !isActive && 'text-muted-foreground',
      )}
    >
      {children}
    </button>
  );
}

function ToolbarDivider() {
  return <div className="mx-0.5 h-5 w-px bg-border" />;
}

function EditorToolbar({
  editor,
  isSourceView,
  setIsSourceView,
}: {
  editor: Editor;
  isSourceView: boolean;
  setIsSourceView: (val: boolean) => void;
}) {
  const fileInputRef = useRef<HTMLInputElement>(null);

  const setLink = () => {
    const previousUrl = editor.getAttributes('link').href;
    const url = window.prompt('URL:', previousUrl);

    if (url === null) {
      return;
    }

    if (url === '') {
      editor.chain().focus().extendMarkRange('link').unsetLink().run();
      return;
    }

    editor.chain().focus().extendMarkRange('link').setLink({ href: url }).run();
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result === 'string') {
          editor.chain().focus().setImage({ src: reader.result }).run();
        }
      };
      reader.readAsDataURL(file);
    }
    e.target.value = '';
  };

  return (
    <div className="tiptap-toolbar flex flex-wrap items-center gap-1 border-b border-border bg-muted/30 px-2 py-1.5">
      {/* Source View Toggle */}
      <ToolbarButton
        onClick={() => setIsSourceView(!isSourceView)}
        isActive={isSourceView}
        title="Source Code View"
      >
        <Code className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Font Family Selector */}
      <select
        onChange={(e) => {
          if (e.target.value === 'default') {
            (editor.chain().focus() as any).unsetFontFamily().run();
          } else {
            (editor.chain().focus() as any).setFontFamily(e.target.value).run();
          }
        }}
        value={editor.getAttributes('textStyle').fontFamily || 'default'}
        disabled={isSourceView}
        className="h-7 rounded border border-border bg-background px-1.5 py-0.5 text-xs font-medium focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
        title="Font Family"
      >
        <option value="default">Font Family</option>
        <option value="Arial">Arial</option>
        <option value="Inter">Inter</option>
        <option value="Georgia">Georgia</option>
        <option value="Times New Roman">Times New Roman</option>
        <option value="Courier New">Courier New</option>
        <option value="Verdana">Verdana</option>
      </select>

      {/* Font Size Selector */}
      <select
        onChange={(e) => {
          if (e.target.value === 'default') {
            (editor.chain().focus() as any).unsetFontSize().run();
          } else {
            (editor.chain().focus() as any).setFontSize(e.target.value).run();
          }
        }}
        value={editor.getAttributes('textStyle').fontSize || 'default'}
        disabled={isSourceView}
        className="h-7 rounded border border-border bg-background px-1.5 py-0.5 text-xs font-medium focus:ring-1 focus:ring-ring focus:outline-none disabled:opacity-50"
        title="Font Size"
      >
        <option value="default">Font Size</option>
        <option value="12px">12px</option>
        <option value="14px">14px</option>
        <option value="16px">16px</option>
        <option value="18px">18px</option>
        <option value="20px">20px</option>
        <option value="24px">24px</option>
        <option value="28px">28px</option>
        <option value="32px">32px</option>
      </select>

      <ToolbarDivider />

      {/* Text formatting */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBold().run()}
        isActive={editor.isActive('bold')}
        disabled={isSourceView}
        title="Bold (Ctrl+B)"
      >
        <Bold className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleItalic().run()}
        isActive={editor.isActive('italic')}
        disabled={isSourceView}
        title="Italic (Ctrl+I)"
      >
        <Italic className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleUnderline().run()}
        isActive={editor.isActive('underline')}
        disabled={isSourceView}
        title="Underline (Ctrl+U)"
      >
        <UnderlineIcon className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleStrike().run()}
        isActive={editor.isActive('strike')}
        disabled={isSourceView}
        title="Strikethrough"
      >
        <Strikethrough className="h-3.5 w-3.5" />
      </ToolbarButton>

      {/* Text Color Picker */}
      <div className="relative inline-flex items-center gap-1 ml-1" title="Text Color">
        <Baseline className="h-3.5 w-3.5 text-muted-foreground" />
        <input
          type="color"
          onInput={(e) => editor.chain().focus().setColor((e.target as HTMLInputElement).value).run()}
          value={editor.getAttributes('textStyle').color || '#000000'}
          disabled={isSourceView}
          className="w-5 h-5 cursor-pointer rounded border border-border p-0 bg-transparent disabled:opacity-50"
        />
      </div>

      {/* Remove Formatting */}
      <ToolbarButton
        onClick={() => editor.chain().focus().clearNodes().unsetAllMarks().run()}
        disabled={isSourceView}
        title="Remove Formatting"
      >
        <Paintbrush className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Alignment */}
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('left').run()}
        isActive={editor.isActive({ textAlign: 'left' })}
        disabled={isSourceView}
        title="Align Left"
      >
        <AlignLeft className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('center').run()}
        isActive={editor.isActive({ textAlign: 'center' })}
        disabled={isSourceView}
        title="Align Center"
      >
        <AlignCenter className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('right').run()}
        isActive={editor.isActive({ textAlign: 'right' })}
        disabled={isSourceView}
        title="Align Right"
      >
        <AlignRight className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setTextAlign('justify').run()}
        isActive={editor.isActive({ textAlign: 'justify' })}
        disabled={isSourceView}
        title="Justify"
      >
        <AlignJustify className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Headings */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 1 }).run()}
        isActive={editor.isActive('heading', { level: 1 })}
        disabled={isSourceView}
        title="Heading 1"
      >
        <Heading1 className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 2 }).run()}
        isActive={editor.isActive('heading', { level: 2 })}
        disabled={isSourceView}
        title="Heading 2"
      >
        <Heading2 className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleHeading({ level: 3 }).run()}
        isActive={editor.isActive('heading', { level: 3 })}
        disabled={isSourceView}
        title="Heading 3"
      >
        <Heading3 className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Lists */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBulletList().run()}
        isActive={editor.isActive('bulletList')}
        disabled={isSourceView}
        title="Bullet List"
      >
        <List className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
        isActive={editor.isActive('orderedList')}
        disabled={isSourceView}
        title="Numbered List"
      >
        <ListOrdered className="h-3.5 w-3.5" />
      </ToolbarButton>

      {/* Indentation */}
      <ToolbarButton
        onClick={() => (editor.chain().focus() as any).outdent().run()}
        disabled={isSourceView}
        title="Decrease Indent"
      >
        <OutdentIcon className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => (editor.chain().focus() as any).indent().run()}
        disabled={isSourceView}
        title="Increase Indent"
      >
        <IndentIcon className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Links */}
      <ToolbarButton
        onClick={setLink}
        isActive={editor.isActive('link')}
        disabled={isSourceView}
        title="Insert Link"
      >
        <LinkIcon className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().unsetLink().run()}
        disabled={isSourceView || !editor.isActive('link')}
        title="Remove Link"
      >
        <Link2Off className="h-3.5 w-3.5" />
      </ToolbarButton>

      {/* Image Upload */}
      <div className="relative inline-flex items-center gap-1">
        <input
          type="file"
          accept="image/*"
          ref={fileInputRef}
          onChange={handleImageUpload}
          className="hidden"
        />
        <ToolbarButton
          onClick={() => fileInputRef.current?.click()}
          disabled={isSourceView}
          title="Insert Image"
        >
          <ImageIcon className="h-3.5 w-3.5" />
        </ToolbarButton>
        {editor.isActive('image') && !isSourceView && (
          <ToolbarButton
            onClick={() => editor.chain().focus().deleteSelection().run()}
            title="Remove Image"
          >
            <Trash2 className="h-3.5 w-3.5 text-red-500" />
          </ToolbarButton>
        )}
      </div>

      <ToolbarDivider />

      {/* Block quote & HR */}
      <ToolbarButton
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
        isActive={editor.isActive('blockquote')}
        disabled={isSourceView}
        title="Blockquote"
      >
        <Quote className="h-3.5 w-3.5" />
      </ToolbarButton>
      <ToolbarButton
        onClick={() => editor.chain().focus().setHorizontalRule().run()}
        disabled={isSourceView}
        title="Horizontal Rule"
      >
        <Minus className="h-3.5 w-3.5" />
      </ToolbarButton>

      <ToolbarDivider />

      {/* Table operations */}
      <ToolbarButton
        onClick={() =>
          editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        }
        disabled={isSourceView || editor.isActive('table')}
        title="Insert Table (3×3)"
      >
        <TableIcon className="h-3.5 w-3.5" />
      </ToolbarButton>
      {editor.isActive('table') && !isSourceView && (
        <>
          <ToolbarButton
            onClick={() => editor.chain().focus().addRowAfter().run()}
            title="Add Row Below"
          >
            +Row
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().addColumnAfter().run()}
            title="Add Column Right"
          >
            +Col
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().deleteRow().run()}
            title="Delete Row"
          >
            −Row
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().deleteColumn().run()}
            title="Delete Column"
          >
            −Col
          </ToolbarButton>
          <ToolbarButton
            onClick={() => editor.chain().focus().deleteTable().run()}
            title="Delete Table"
          >
            ✕Table
          </ToolbarButton>
        </>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Tiptap Editor Surface
// ---------------------------------------------------------------------------

type TiptapEditorSurfaceProps = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
  disabled: boolean;
  placeholder?: string;
  minHeight: number;
};

function TiptapEditorSurface({
  value,
  onChange,
  onBlur,
  disabled,
  placeholder,
  minHeight,
}: TiptapEditorSurfaceProps) {
  const onChangeRef = useRef(onChange);
  const onBlurRef = useRef(onBlur);
  /** Tracks the last HTML we emitted via onChange so we skip no-op setContent calls. */
  const lastEmittedRef = useRef<string | null>(null);

  const [isSourceView, setIsSourceView] = useState(false);
  const [sourceCode, setSourceCode] = useState(value);
  
  const isTogglingSourceViewRef = useRef(false);
  const latestValueRef = useRef(value);
  const isSourceViewRef = useRef(isSourceView);

  onChangeRef.current = onChange;
  onBlurRef.current = onBlur;

  useEffect(() => {
    latestValueRef.current = value;
  }, [value]);

  useEffect(() => {
    isSourceViewRef.current = isSourceView;
  }, [isSourceView]);

  useEffect(() => {
    return () => {
      // If we unmount while in source view, make sure we trigger save
      if (isSourceViewRef.current) {
        onBlurRef.current?.(latestValueRef.current);
      }
    };
  }, []);

  const editor = useEditor({
    extensions: [
      StarterKit.configure({
        // Disable the built-in history if you ever integrate y.js collab;
        // for now keep it enabled (default).
      }),
      Underline,
      TextStyle,
      Color,
      TextAlign.configure({
        types: ['heading', 'paragraph'],
      }),
      FontFamily,
      FontSize,
      Indent,
      Link.configure({
        openOnClick: false,
        HTMLAttributes: {
          class: 'text-primary underline cursor-pointer',
        },
      }),
      Image.configure({
        HTMLAttributes: {
          class: 'max-w-full rounded-md shadow-sm border border-border inline-block',
        },
      }),
      Table.configure({
        resizable: true,
        HTMLAttributes: { class: 'tiptap-table' },
      }),
      TableRow,
      TableCell,
      TableHeader,
      Placeholder.configure({
        placeholder: placeholder ?? 'Start typing…',
      }),
    ],
    content: normalizeRichTextHtml(value) || '',
    editable: !disabled,
    autofocus: 'end',
    onUpdate: ({ editor: ed }) => {
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onChangeRef.current(html);
      setSourceCode(html);
    },
    onBlur: ({ editor: ed }) => {
      if (isTogglingSourceViewRef.current) return;
      const html = ed.getHTML();
      lastEmittedRef.current = html;
      onBlurRef.current?.(html);
    },
  });

  // Sync external `value` prop → editor content (without resetting caret)
  useEffect(() => {
    if (!editor || editor.isDestroyed || isSourceView) return;

    const next = normalizeRichTextHtml(value);

    // If the value came from our own onChange, skip to avoid caret jump
    if (lastEmittedRef.current !== null) {
      const currentHtml = editor.getHTML();
      // Normalize both for comparison: Tiptap wraps empty as <p></p>
      const isNextEmpty = isRichTextEmpty(next);
      const isCurrentEmpty = isRichTextEmpty(currentHtml);
      if (isNextEmpty && isCurrentEmpty) {
        lastEmittedRef.current = next;
        setSourceCode(next);
        return;
      }
      if (next === lastEmittedRef.current || next === currentHtml) {
        return;
      }
    }

    // External value changed — update content without resetting selection
    editor.commands.setContent(next || '', { emitUpdate: false });
    lastEmittedRef.current = editor.getHTML();
    setSourceCode(editor.getHTML());
  }, [value, editor, isSourceView]);

  // Sync `disabled` prop
  useEffect(() => {
    if (!editor || editor.isDestroyed) return;
    editor.setEditable(!disabled);
  }, [disabled, editor]);

  if (!editor) return null;

  const handleSourceViewToggle = (val: boolean) => {
    isTogglingSourceViewRef.current = true;
    if (!val) {
      // Syncing back to editor
      editor.commands.setContent(sourceCode || '', { emitUpdate: true });
    } else {
      setSourceCode(editor.getHTML());
    }
    setIsSourceView(val);
    setTimeout(() => {
      isTogglingSourceViewRef.current = false;
    }, 0);
  };

  return (
    <div className="tiptap-editor-wrapper">
      {!disabled && (
        <EditorToolbar
          editor={editor}
          isSourceView={isSourceView}
          setIsSourceView={handleSourceViewToggle}
        />
      )}
      {isSourceView ? (
        <textarea
          autoFocus
          value={sourceCode}
          onChange={(e) => {
            const val = e.target.value;
            setSourceCode(val);
            onChangeRef.current(val);
          }}
          onBlur={() => {
            if (isTogglingSourceViewRef.current) return;
            onBlurRef.current?.(sourceCode);
          }}
          className="w-full font-mono text-xs p-3 border-0 focus:ring-0 focus:outline-none resize-y bg-slate-950 text-slate-100"
          style={{ minHeight }}
        />
      ) : (
        <EditorContent
          editor={editor}
          className="tiptap-editor"
          style={{ minHeight }}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Public Component (API unchanged)
// ---------------------------------------------------------------------------

export type RichTextEditorProps = {
  value: string;
  onChange: (value: string) => void;
  onBlur?: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
  minHeight?: number;
  id?: string;
  className?: string;
  /** When true, skip the inactive preview surface and start directly in editing mode. */
  autoActivate?: boolean;
};

export function RichTextEditor({
  value,
  onChange,
  onBlur,
  disabled = false,
  placeholder,
  minHeight = 200,
  id,
  className,
  autoActivate = false,
}: RichTextEditorProps) {
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [activated, setActivated] = useState(autoActivate);
  const onBlurRef = useRef(onBlur);
  const onChangeRef = useRef(onChange);

  onBlurRef.current = onBlur;
  onChangeRef.current = onChange;

  const handleActivate = useCallback(() => {
    if (disabled || activated) return;
    setActivated(true);
  }, [disabled, activated]);

  // Outside-click / focus-out detection to deactivate
  useEffect(() => {
    if (!activated) return;

    const handleOutsideInteraction = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;

      // Ignore focusin events that target body/html to prevent deactivation when elements are unmounted/toggled inside the editor
      if (event.type === 'focusin' && (target === document.body || target === document.documentElement)) {
        return;
      }

      // Stay active if inside the editor wrapper
      if (wrapperRef.current?.contains(target)) return;

      // Tiptap doesn't portal UI like CKEditor did, so no extra selectors needed.
      // However, Tiptap's table column-resize handle creates a div.column-resize-handle
      // directly on document.body. Let's keep that case covered:
      if (target.closest('.column-resize-handle')) return;

      setActivated(false);
    };

    document.addEventListener('mousedown', handleOutsideInteraction, true);
    document.addEventListener('focusin', handleOutsideInteraction, true);

    return () => {
      document.removeEventListener('mousedown', handleOutsideInteraction, true);
      document.removeEventListener('focusin', handleOutsideInteraction, true);
    };
  }, [activated]);

  const editorShellClass = cn(
    'rich-text-editor overflow-hidden rounded-md border border-input bg-background',
    className,
  );

  if (!activated) {
    return (
      <div className={editorShellClass}>
        <RichTextInactiveSurface
          id={id}
          value={value}
          placeholder={placeholder}
          minHeight={minHeight}
          disabled={disabled}
          onActivate={handleActivate}
        />
      </div>
    );
  }

  return (
    <div ref={wrapperRef} className={editorShellClass}>
      <TiptapEditorSurface
        value={value}
        onChange={onChange}
        onBlur={onBlur}
        disabled={disabled}
        placeholder={placeholder}
        minHeight={minHeight}
      />
    </div>
  );
}
