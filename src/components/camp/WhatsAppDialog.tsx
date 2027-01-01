import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { useEffect, useState } from 'react';
import { postToWorkflow } from '@/lib/api';
import { useToast } from '@/hooks/use-toast';
import { WORKFLOW_URL } from '@/config';
import { getJwtToken, getCurrentUser } from '@/lib/authService';

interface WhatsAppDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    patientName?: string;
    campCode?: string;
    onSend?: (data: any) => void;
}

export const WhatsAppDialog = ({ open, onOpenChange, patientName, campCode, onSend }: WhatsAppDialogProps) => {
    const [message, setMessage] = useState('');
    const [template, setTemplate] = useState('');
    const [file, setFile] = useState<File | null>(null);
    const [templates, setTemplates] = useState<any[]>([]);
    const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
    const [isSending, setIsSending] = useState(false);
    const [orgName, setOrgName] = useState('Baines International Healthcare');
    const { toast } = useToast();

    useEffect(() => {
        if (open) {
            setFile(null);
            setMessage('');
            setTemplate('');
            const fileInput = document.getElementById('wa-file-upload') as HTMLInputElement;
            if (fileInput) fileInput.value = '';
            fetchTemplates();
        }
    }, [open]);

    const fetchTemplates = async () => {
        setIsLoadingTemplates(true);
        try {
            const { data: responseData } = await postToWorkflow<any>("wf-campwhatsapp", {
                action: "messagefetch"
            });
            console.log("WHATSAPP FETCH RESPONSE:", responseData);

            // Handle array-wrapped or direct object response
            const data = Array.isArray(responseData) ? responseData[0] : responseData;

            if (data) {
                // Parse stringified Message array
                const messageSource = data.Message || data.message;
                if (messageSource && typeof messageSource === 'string') {
                    try {
                        const parsedMessages = JSON.parse(messageSource);
                        console.log("PARSED MESSAGES:", parsedMessages);
                        setTemplates(Array.isArray(parsedMessages) ? parsedMessages : []);
                    } catch (e) {
                        console.error("Error parsing templates string:", e);
                    }
                } else if (Array.isArray(messageSource)) {
                    setTemplates(messageSource);
                }

                const orgSource = data.Organisation || data.organisation;
                if (orgSource) {
                    if (typeof orgSource === 'string') {
                        try {
                            const parsedOrg = JSON.parse(orgSource);
                            const org = Array.isArray(parsedOrg) ? parsedOrg[0] : parsedOrg;
                            if (org?.Organisation || org?.Name) {
                                setOrgName(org.Organisation || org.Name);
                            }
                        } catch (e) {
                            console.error("Error parsing organisation string:", e);
                        }
                    } else if (Array.isArray(orgSource)) {
                        const org = orgSource[0];
                        if (org?.Organisation || org?.Name) {
                            setOrgName(org.Organisation || org.Name);
                        }
                    } else if (typeof orgSource === 'object') {
                        setOrgName((orgSource as any).Organisation || (orgSource as any).Name || orgName);
                    }
                }
            }
        } catch (err) {
            console.error("Failed to fetch templates:", err);
        } finally {
            setIsLoadingTemplates(false);
        }
    };

    const handleTemplateChange = (val: string) => {
        setTemplate(val);
        console.log("TEMPLATE SELECTED VALUE:", val);

        // Find by ID/Value or fallback to index if val is a number string
        let selected = templates.find(t =>
            String(t.rowID) === val ||
            String(t.id) === val ||
            String(t.TemplateID) === val ||
            String(t.Value) === val ||
            String(t.Name) === val
        );

        // Fallback to index if not found and val is a numeric string
        if (!selected && /^\d+$/.test(val)) {
            selected = templates[parseInt(val, 10)];
        }

        console.log("SELECTED TEMPLATE OBJECT:", selected);
        if (selected) {
            const content = selected.Message || selected.message || selected.Content || '';
            setMessage(content);
        }
    };

    const handleSend = async () => {
        if (!message.trim() && !file) {
            toast({ title: "Validation Error", description: "Please enter a message or upload a file", variant: "destructive" });
            return;
        }

        const user = getCurrentUser();
        const userEmail = user?.email || "";

        setIsSending(true);
        try {
            // Determine file type: 'pdf' for PDFs, 'image' for images, 'document' for others
            let fileType = 'text';
            if (file) {
                const mime = (file.type || '').toLowerCase();
                if (mime === 'application/pdf') fileType = 'pdf';
                else if (mime.startsWith('image/')) fileType = 'image';
                else fileType = 'document';
            }

            const formData = new FormData();
            const guid = typeof crypto !== 'undefined' && crypto.randomUUID ? crypto.randomUUID() : `file-${Date.now()}`;

            // Append text fields
            formData.append("action", "messagesend");
            formData.append("campcode", campCode || "");
            formData.append("messageBox", message);
            formData.append("templateType", message);
            formData.append("messagetemplate", message);
            formData.append("messageType", file ? "media" : "text");
            formData.append("fileType", file ? fileType : "text");
            formData.append("socket_id", "rp9tS50lduhZspM9ADYL");
            formData.append("userEmail", userEmail || "");

            if (file) {
                formData.append("guid", guid);
                formData.append("total_file_count", "1");
                formData.append("current_file_index", "0");
                // Append file last — field name MUST be "upload_file[]"
                formData.append("upload_file[]", file, file.name);
            }

            const token = getJwtToken();
            const response = await fetch(`${WORKFLOW_URL}/wf-campwhatsappfilecreation`, {
                method: 'POST',
                body: formData,
                headers: token ? { Authorization: `Bearer ${token}` } : undefined
            });

            if (!response.ok) {
                throw new Error(`Send failed: ${response.status}`);
            }

            let responseData;
            try {
                responseData = await response.json();
                console.log("WHATSAPP SEND RESPONSE:", responseData);
            } catch (e) {
                console.log("WHATSAPP SEND RAW RESPONSE:", await response.text());
            }

            toast({ title: "Success", description: "WhatsApp message sent successfully" });
            if (onSend) onSend({ file: file ? file.name : undefined, message });
            onOpenChange(false);
        } catch (err) {
            console.error("Failed to send WhatsApp:", err);
            toast({ title: "Error", description: err instanceof Error ? err.message : "Failed to send message", variant: "destructive" });
        } finally {
            setIsSending(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="flex w-[calc(100%-2rem)] max-h-[min(90dvh,720px)] flex-col gap-0 overflow-hidden border-none bg-white p-0 shadow-2xl sm:max-w-[640px] sm:rounded-xl">
                <DialogHeader className="shrink-0 bg-blue-600 px-6 py-4">
                    <DialogTitle className="text-lg font-semibold text-white">Send WhatsApp Message</DialogTitle>
                </DialogHeader>

                <div className="min-h-0 flex-1 space-y-5 overflow-y-auto p-6">
                    <p className="text-sm text-gray-600">You are about to send a message to the selected lead.</p>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Message Template:</label>
                        <Select value={template} onValueChange={handleTemplateChange}>
                            <SelectTrigger className="w-full bg-gray-50 border-gray-200">
                                <SelectValue placeholder={isLoadingTemplates ? "Loading templates..." : "-- Select a message --"} />
                            </SelectTrigger>
                            <SelectContent>
                                {templates.length > 0 ? (
                                    templates.map((t, idx) => (
                                        <SelectItem key={idx} value={t.rowID || String(idx)}>
                                            {t.Name || t.template_name || (t.Message?.substring(0, 60) + (t.Message?.length > 60 ? '...' : ''))}
                                        </SelectItem>
                                    ))
                                ) : (
                                    <SelectItem value="none" disabled>No templates available</SelectItem>
                                )}
                            </SelectContent>
                        </Select>
                    </div>

                    <div className="space-y-2">
                        <label className="text-sm font-medium text-gray-700">Message Preview:</label>
                        <div className="border border-blue-100 bg-blue-50/30 rounded-lg overflow-hidden">
                            <div className="px-4 py-3 border-b border-blue-100/50 bg-white/50">
                                <span className="text-blue-900 font-medium">Hello {patientName || 'Name'},</span>
                            </div>
                            <div className="relative">
                                <Textarea
                                    value={message}
                                    onChange={(e) => setMessage(e.target.value.slice(0, 500))}
                                    placeholder="Select a template above or type your message here..."
                                    className="min-h-[100px] max-h-[180px] resize-y border-none bg-transparent px-4 py-3 text-gray-700 placeholder:text-gray-400 focus-visible:ring-0"
                                />
                                <div className="absolute bottom-2 right-4 text-[10px] text-gray-400">
                                    {message.length} / 500 characters
                                </div>
                            </div>
                            <div className="px-4 py-4 border-t border-blue-100/50 bg-white/50 text-xs text-gray-500 space-y-1">
                                <div>Thank you,</div>
                                <div className="font-semibold text-gray-700">{orgName}</div>
                            </div>
                        </div>
                    </div>

                    <div className="space-y-3">
                        <label className="text-sm font-medium text-gray-700">Upload File:</label>
                        <div className="space-y-2">
                            <p className="text-xs text-gray-500">Drop Here!</p>
                            <div className="flex items-center gap-3">
                                <Button
                                    variant="outline"
                                    className="bg-blue-600 hover:bg-blue-700 text-white hover:text-white border-none h-9 px-4 flex items-center gap-2 text-sm"
                                    onClick={() => document.getElementById('wa-file-upload')?.click()}
                                >
                                    Choose File
                                </Button>
                                <input
                                    id="wa-file-upload"
                                    type="file"
                                    className="hidden"
                                    onChange={(e) => setFile(e.target.files?.[0] || null)}
                                    accept=".pdf,image/*"
                                />
                                {file && <span className="text-xs text-gray-600 truncate max-w-[200px]">{file.name}</span>}
                            </div>
                            <p className="text-[10px] text-gray-400 italic">Allowed: PDF or Image (JPG, PNG, GIF, WEBP)</p>
                        </div>
                    </div>
                </div>

                <DialogFooter className="shrink-0 flex items-center justify-start gap-3 border-t border-gray-100 bg-white px-6 py-4">
                    <Button
                        onClick={handleSend}
                        disabled={isSending}
                        className="bg-blue-600 hover:bg-blue-700 text-white px-6 h-10 rounded-lg font-semibold text-sm"
                    >
                        {isSending ? "Sending..." : "Send Message"}
                    </Button>
                    <Button
                        variant="outline"
                        onClick={() => onOpenChange(false)}
                        className="text-blue-600 border-blue-600/30 hover:bg-blue-600/8 hover:border-blue-600 hover:text-blue-600 h-10 px-6 text-sm font-medium bg-transparent rounded-xl"
                    >
                        Cancel
                    </Button>
                </DialogFooter>
            </DialogContent>
        </Dialog>
    );
};
