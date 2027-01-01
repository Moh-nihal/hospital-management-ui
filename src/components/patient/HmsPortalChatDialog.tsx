import { useCallback, useEffect, useId, useRef, useState } from 'react';
import { Bookmark, ChevronRight, Globe, Send } from 'lucide-react';
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { cn } from '@/lib/utils';

const GD_ICON = `${import.meta.env.BASE_URL}images/gd-icon.svg`;

const PREDEFINED_QUESTIONS = [
    'Summarize this patient\'s health?',
    'Prioritize conditions by severity and impact on overall health.',
    'What are their available treatment options?',
] as const;

const STATIC_BOT_REPLY =
    "The answer you're looking for isn't in your current source. Consider adding the relevant dataset or try the global search option";

const INTRO_TEXT = 'Hi, What consultation may I offer for this patient?';

function formatChatTime(d: Date): string {
    return d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
}

type Turn =
    | { id: string; role: 'welcome' }
    | { id: string; role: 'user'; text: string; at: string }
    | { id: string; role: 'botReply'; at: string };

export type HmsPortalChatDialogProps = {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    /** Shown under user bubbles (e.g. contact email). */
    userSubtitle?: string;
};

export function HmsPortalChatDialog({ open, onOpenChange, userSubtitle = 'You' }: HmsPortalChatDialogProps) {
    const headingId = useId();
    const [input, setInput] = useState('');
    const [turns, setTurns] = useState<Turn[]>([{ id: 'welcome', role: 'welcome' }]);
    const scrollRef = useRef<HTMLDivElement>(null);

    useEffect(() => {
        if (open) {
            setTurns([{ id: 'welcome', role: 'welcome' }]);
            setInput('');
        }
    }, [open]);

    const appendExchange = useCallback((userText: string) => {
        const t = formatChatTime(new Date());
        const uid = `u-${Date.now()}`;
        const bid = `b-${Date.now()}`;
        setTurns((prev) => [
            ...prev.filter((x) => x.role !== 'welcome'),
            { id: uid, role: 'user', text: userText, at: t },
            { id: bid, role: 'botReply', at: t },
        ]);
    }, []);

    useEffect(() => {
        const el = scrollRef.current;
        if (el) el.scrollTop = el.scrollHeight;
    }, [turns]);

    const handlePredefined = (q: string) => {
        appendExchange(q);
    };

    const handleSend = () => {
        const t = input.trim();
        if (!t) return;
        appendExchange(t);
        setInput('');
    };

    const showWelcome = turns.some((x) => x.role === 'welcome');

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent
                className={cn(
                    'flex max-h-[min(640px,85vh)] w-[calc(100vw-1.5rem)] max-w-md flex-col gap-0 overflow-hidden p-0 sm:rounded-xl',
                )}
                aria-labelledby={headingId}
            >
                <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-4 py-3 pr-14">
                    <div className="flex items-center gap-3">
                        <img
                            src={GD_ICON}
                            alt=""
                            className="h-9 w-9 shrink-0 rounded-full border-2 border-primary/25"
                        />
                        <DialogTitle id={headingId} className="text-left text-base font-semibold">
                            HMS Portal
                        </DialogTitle>
                    </div>
                </DialogHeader>

                <div
                    ref={scrollRef}
                    className="min-h-0 flex-1 overflow-y-auto bg-muted/30 px-4 py-4"
                >
                    <div className="mb-4 flex justify-center">
                        <span className="rounded-full bg-muted px-3 py-0.5 text-xs font-medium text-muted-foreground">
                            Today
                        </span>
                    </div>

                    {showWelcome && (
                        <div className="mb-6 flex gap-3">
                            <img src={GD_ICON} alt="" className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-border" />
                            <div className="min-w-0 flex-1 space-y-3">
                                <p className="text-sm font-medium text-foreground">{INTRO_TEXT}</p>
                                <div className="flex flex-col gap-2">
                                    {PREDEFINED_QUESTIONS.map((q) => (
                                        <button
                                            key={q}
                                            type="button"
                                            onClick={() => handlePredefined(q)}
                                            className={cn(
                                                'flex w-full items-center justify-between gap-2 rounded-lg border border-orange-200 bg-orange-50/90 px-3 py-2.5 text-left text-sm text-foreground',
                                                'transition-colors hover:bg-orange-100/90',
                                            )}
                                        >
                                            <span className="leading-snug">{q}</span>
                                            <ChevronRight className="h-4 w-4 shrink-0 text-primary" />
                                        </button>
                                    ))}
                                </div>
                                <p className="text-xs text-muted-foreground">Or ask your questions</p>
                                <div className="flex items-center gap-2 pt-1 text-xs text-muted-foreground">
                                    <img src={GD_ICON} alt="" className="h-5 w-5 rounded-full" />
                                    <span className="font-medium text-foreground">HMS Portal</span>
                                    <span>{formatChatTime(new Date())}</span>
                                </div>
                            </div>
                        </div>
                    )}

                    {turns.map((turn) => {
                        if (turn.role === 'welcome') return null;
                        if (turn.role === 'user') {
                            return (
                                <div key={turn.id} className="mb-4 flex flex-col items-end gap-1">
                                    <div className="max-w-[92%] rounded-lg bg-primary px-3 py-2.5 text-sm text-primary-foreground shadow-sm">
                                        {turn.text}
                                    </div>
                                    <div className="text-xs text-muted-foreground">
                                        {userSubtitle} · {turn.at}
                                    </div>
                                </div>
                            );
                        }
                        return (
                            <div key={turn.id} className="mb-4 flex gap-3">
                                <img
                                    src={GD_ICON}
                                    alt=""
                                    className="mt-0.5 h-8 w-8 shrink-0 rounded-full border border-border"
                                />
                                <div className="min-w-0 flex-1">
                                    <div className="rounded-lg border border-border bg-card px-3 py-3 text-sm leading-relaxed text-foreground shadow-sm">
                                        {STATIC_BOT_REPLY}
                                        <div className="mt-3 flex flex-wrap gap-2">
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-8 gap-1.5 text-xs"
                                                onClick={() => {}}
                                            >
                                                <Bookmark className="h-3.5 w-3.5" />
                                                Save
                                            </Button>
                                            <Button
                                                type="button"
                                                variant="outline"
                                                size="sm"
                                                className="h-8 gap-1.5 text-xs"
                                                onClick={() => {}}
                                            >
                                                <Globe className="h-3.5 w-3.5" />
                                                Translate
                                            </Button>
                                        </div>
                                    </div>
                                    <div className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                        <img src={GD_ICON} alt="" className="h-5 w-5 rounded-full" />
                                        <span className="font-medium text-foreground">HMS Portal</span>
                                        <span>{turn.at}</span>
                                    </div>
                                </div>
                            </div>
                        );
                    })}
                </div>

                <div className="flex-shrink-0 border-t border-border bg-background p-3">
                    <div className="flex items-center gap-2 rounded-lg border border-input bg-muted/40 p-1.5">
                        <Input
                            value={input}
                            onChange={(e) => setInput(e.target.value)}
                            onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                    e.preventDefault();
                                    handleSend();
                                }
                            }}
                            placeholder="Start Message"
                            className="h-10 flex-1 border-0 bg-transparent shadow-none focus-visible:ring-0"
                        />
                        <Button
                            type="button"
                            size="icon"
                            variant="secondary"
                            className="h-9 w-9 shrink-0"
                            aria-label="Send"
                            onClick={handleSend}
                            disabled={!input.trim()}
                        >
                            <Send className="h-4 w-4" />
                        </Button>
                    </div>
                </div>
            </DialogContent>
        </Dialog>
    );
}
