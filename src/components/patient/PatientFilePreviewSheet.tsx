import { useEffect, useState } from "react";
import { Download, FileWarning, Loader2 } from "lucide-react";
import {
    Sheet,
    SheetContent,
    SheetDescription,
    SheetHeader,
    SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import { fetchPatient360FilePreview } from "@/lib/patient360Workflow";
import { cn } from "@/lib/utils";
import { CsvFilePreview } from "@/components/patient/CsvFilePreview";

export type PatientFilePreviewTarget = { fileId: string; label: string };

export type WorkflowFilePreviewFetch = (
    fileId: string,
    signal?: AbortSignal,
    fileNameHint?: string,
) => Promise<{ blob: Blob; mimeType: string } | { error: string }>;

type PatientFilePreviewSheetProps = {
    target: PatientFilePreviewTarget | null;
    onOpenChange: (open: boolean) => void;
    fetchPreview?: WorkflowFilePreviewFetch;
};

type PreviewVariant = "pdf" | "image" | "docx-html" | "csv" | "text" | "unsupported";

function classifyPreview(mimeType: string, label: string): PreviewVariant {
    const lower = label.toLowerCase();
    const m = mimeType.toLowerCase();
    if (m === "application/pdf" || lower.endsWith(".pdf")) return "pdf";
    if (m.startsWith("image/")) return "image";
    if (/\.(png|jpe?g|gif|webp|bmp|svg)$/i.test(lower)) return "image";
    if (
        m.includes("wordprocessingml") ||
        m.includes("officedocument.wordprocessingml") ||
        lower.endsWith(".docx")
    ) {
        return "docx-html";
    }
    if (m === "text/csv" || m.includes("csv") || lower.endsWith(".csv")) {
        return "csv";
    }
    if (m.startsWith("text/") || lower.endsWith(".txt")) {
        return "text";
    }
    return "unsupported";
}

export function PatientFilePreviewSheet({
    target,
    onOpenChange,
    fetchPreview = fetchPatient360FilePreview,
}: PatientFilePreviewSheetProps) {
    const open = target != null;
    const [objectUrl, setObjectUrl] = useState<string | null>(null);
    const [docxHtml, setDocxHtml] = useState<string | null>(null);
    const [csvText, setCsvText] = useState<string | null>(null);
    const [variant, setVariant] = useState<PreviewVariant>("unsupported");
    const [loading, setLoading] = useState(false);
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        return () => {
            if (objectUrl) URL.revokeObjectURL(objectUrl);
        };
    }, [objectUrl]);

    useEffect(() => {
        if (!target?.fileId) {
            setObjectUrl(null);
            setDocxHtml(null);
            setCsvText(null);
            setVariant("unsupported");
            setError(null);
            setLoading(false);
            return;
        }

        const ac = new AbortController();
        setLoading(true);
        setError(null);
        setDocxHtml(null);
        setCsvText(null);
        setObjectUrl((prev) => {
            if (prev) URL.revokeObjectURL(prev);
            return null;
        });

        void (async () => {
            const finish = () => {
                if (!ac.signal.aborted) setLoading(false);
            };

            const res = await fetchPreview(target.fileId, ac.signal, target.label);
            if (ac.signal.aborted) {
                finish();
                return;
            }

            if ("error" in res) {
                setError(res.error);
                finish();
                return;
            }

            let v = classifyPreview(res.mimeType, target.label);
            const url = URL.createObjectURL(res.blob);

            // If CSV, text, or unsupported binary, test if readable text for CSV preview
            if (v === "csv" || v === "text" || v === "unsupported") {
                try {
                    const text = await res.blob.text();
                    const trimmed = text.trim();
                    const isPrintableText = /^[\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u0100-\uFFFF]*$/.test(trimmed.slice(0, 1000));
                    if (isPrintableText && trimmed.length > 0) {
                        v = "csv";
                        setCsvText(text);
                    }
                } catch {
                    /* ignore */
                }
            }

            setVariant(v);

            if (v === "docx-html") {
                try {
                    const ab = await res.blob.arrayBuffer();
                    const { default: mammoth } = await import("mammoth");
                    const { value: html } = await mammoth.convertToHtml({ arrayBuffer: ab });
                    if (ac.signal.aborted) {
                        URL.revokeObjectURL(url);
                        finish();
                        return;
                    }
                    setDocxHtml(html);
                    setObjectUrl(url);
                } catch {
                    if (ac.signal.aborted) {
                        finish();
                        return;
                    }
                    URL.revokeObjectURL(url);
                    setVariant("unsupported");
                    setDocxHtml(null);
                    setObjectUrl(URL.createObjectURL(res.blob));
                    setError(null);
                }
            } else {
                setObjectUrl(url);
            }

            finish();
        })();

        return () => {
            ac.abort();
        };
    }, [target?.fileId, target?.label, fetchPreview]);

    const label = target?.label?.trim() || "File";

    return (
        <Sheet open={open} onOpenChange={onOpenChange}>
            <SheetContent
                side="right"
                className={cn(
                    "flex h-full w-full flex-col gap-0 border-l bg-background p-0 sm:max-w-none",
                    "data-[state=open]:duration-300 data-[state=closed]:duration-200",
                    "w-[min(100vw,56rem)] max-w-[min(100vw,56rem)]",
                )}
            >
                <SheetHeader className="space-y-0 border-b px-4 py-3 pr-12 text-left">
                    <SheetTitle className="text-base font-semibold">File Preview</SheetTitle>
                    <SheetDescription className="sr-only">
                        Document preview for {label}
                    </SheetDescription>
                </SheetHeader>

                <div className="flex items-center justify-between gap-3 border-b px-4 py-2.5">
                    <p className="min-w-0 truncate text-sm font-medium text-foreground" title={label}>
                        {label}
                    </p>
                    {objectUrl ? (
                        <Button variant="outline" size="sm" className="shrink-0 gap-1.5" asChild>
                            <a href={objectUrl} download={label} target="_blank" rel="noreferrer">
                                <Download className="h-4 w-4" />
                                Download
                            </a>
                        </Button>
                    ) : null}
                </div>

                <div className="relative min-h-0 flex-1 bg-muted/40">
                    {loading ? (
                        <div className="flex h-[calc(100vh-8rem)] flex-col items-center justify-center gap-2 p-6">
                            <Loader2 className="h-10 w-10 animate-spin text-primary" aria-hidden />
                            <p className="text-sm text-muted-foreground">Loading preview…</p>
                        </div>
                    ) : null}
                    {error && !loading ? (
                        <div className="flex h-[calc(100vh-8rem)] items-center justify-center p-6">
                            <p className="max-w-md text-center text-sm text-destructive">{error}</p>
                        </div>
                    ) : null}
                    {objectUrl && !loading && !error && variant === "pdf" ? (
                        <iframe
                            title={label}
                            src={objectUrl}
                            className="absolute inset-0 h-full w-full border-0 bg-white"
                        />
                    ) : null}
                    {objectUrl && !loading && !error && variant === "image" ? (
                        <div className="absolute inset-0 flex items-center justify-center overflow-auto p-4">
                            <img
                                src={objectUrl}
                                alt=""
                                className="max-h-full max-w-full object-contain shadow-sm"
                            />
                        </div>
                    ) : null}
                    {objectUrl && docxHtml != null && !loading && !error && variant === "docx-html" ? (
                        <ScrollArea className="absolute inset-0 h-full">
                            <div
                                className={cn(
                                    "docx-preview px-6 py-4 text-sm text-foreground",
                                    "[&_p]:mb-3 [&_ul]:mb-3 [&_ol]:mb-3 [&_li]:ml-4 [&_table]:mb-4 [&_table]:w-full [&_table]:border-collapse",
                                    "[&_td]:border [&_td]:border-border [&_td]:p-2 [&_th]:border [&_th]:border-border [&_th]:p-2 [&_th]:bg-muted/60",
                                    "[&_img]:max-w-full [&_a]:text-primary [&_a]:underline",
                                )}
                                // eslint-disable-next-line react/no-danger -- trusted workflow file bytes rendered via mammoth
                                dangerouslySetInnerHTML={{ __html: docxHtml }}
                            />
                        </ScrollArea>
                    ) : null}
                    {objectUrl && csvText != null && !loading && !error && (variant === "csv" || variant === "text") ? (
                        <div className="absolute inset-0 h-full w-full">
                            <CsvFilePreview csvText={csvText} />
                        </div>
                    ) : null}
                    {objectUrl && !loading && !error && variant === "unsupported" ? (
                        <div className="flex h-[calc(100vh-8rem)] flex-col items-center justify-center gap-3 p-8 text-center">
                            <FileWarning className="h-12 w-12 text-muted-foreground" aria-hidden />
                            <div className="max-w-sm space-y-1">
                                <p className="text-sm font-medium text-foreground">
                                    No in-browser preview for this file type
                                </p>
                                <p className="text-sm text-muted-foreground">
                                    Browsers cannot show this format inside the app. Use{" "}
                                    <span className="font-medium">Download</span> to open it on your
                                    device.
                                </p>
                            </div>
                        </div>
                    ) : null}
                </div>
            </SheetContent>
        </Sheet>
    );
}
