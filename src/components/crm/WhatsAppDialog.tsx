import { useState, useRef, useEffect, useCallback } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { useToast } from '@/hooks/use-toast';
import { readLoggedInUserEmail, postToWorkflow } from '@/lib/api';
import { WORKFLOW_URL, CRM_WA_MESSAGE_STATUS_WORKFLOW_ID } from '@/config';
import { getJwtToken } from '@/lib/authService';
import { useSocket } from '@/contexts/SocketContext';

/** How long (ms) to wait after the backend 'done' event before querying delivery status.
 *  WhatsApp delivery receipts typically settle within 5-10 seconds. */
const STATUS_CHECK_DELAY_MS = 7000;

interface WhatsAppDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selectedLeadIds: string[];
  isAllSelected: boolean;
  source: 'leads' | 'patients';
}

export function WhatsAppDialog({ open, onOpenChange, selectedLeadIds, isAllSelected, source }: WhatsAppDialogProps) {
  const { toast } = useToast();
  const { addListener, removeListener } = useSocket();

  const [isSending, setIsSending] = useState(false);
  const [isCheckingStatus, setIsCheckingStatus] = useState(false);
  const [messageBox, setMessageBox] = useState('');
  const [templateType, setTemplateType] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [templateFileUrl, setTemplateFileUrl] = useState<string | null>(null);
  const [templateFileData, setTemplateFileData] = useState<string | null>(null);
  const [templates, setTemplates] = useState<any[]>([]);
  const [selectedTemplateObj, setSelectedTemplateObj] = useState<any>(null);
  const [isLoadingTemplates, setIsLoadingTemplates] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Stores the raw Tlogs CSV received from the socket 'done' event
  const pendingTlogsRef = useRef<string | null>(null);
  // Cleanup handle for the delayed status-check timer
  const statusCheckTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  // True from the moment handleSend starts until the socket 'done' event is consumed.
  // Kept as a ref (not state) so its value is always current inside the long-lived
  // socket callback without needing to re-register the listener on every render.
  const awaitingDoneRef = useRef(false);
  // Gates the FcountRes listener — true from fetchMessageStatus until FcountRes is consumed
  const awaitingFcountRef = useRef(false);
  // Stores total message count so FcountRes handler can compute success = total - Fcount
  const totalMessagesRef = useRef(0);

  const MAX_CHARS = 500;

  // Fire-and-forget: triggers crmuiwhatsappmessagestatus WF.
  // Fcount result comes back via the FcountRes socket event, NOT the HTTP response.
  const fetchMessageStatus = useCallback(async (tlogs: string) => {
    const logIds = tlogs.split(',').map(s => s.trim()).filter(Boolean);
    const totalMessages = logIds.length;
    if (totalMessages === 0) return;

    totalMessagesRef.current = totalMessages;
    awaitingFcountRef.current = true;
    setIsCheckingStatus(true);

    try {
      const { error } = await postToWorkflow<any>(
        CRM_WA_MESSAGE_STATUS_WORKFLOW_ID,
        { Tlogs: tlogs, Totalmessages: String(totalMessages), source: source }
      );
      if (error) {
        console.error('[WhatsApp] Status WF trigger error:', error);
        awaitingFcountRef.current = false;
        setIsCheckingStatus(false);
      }
      // Success: wait for FcountRes socket event to show the toast
    } catch (err: any) {
      console.error('[WhatsApp] Status WF trigger error:', err);
      awaitingFcountRef.current = false;
      setIsCheckingStatus(false);
    }
  }, [source]);

  // ─── Socket 'done' listener — registered once on mount, never torn down ────
  //
  // IMPORTANT: The listener must NOT depend on isSending / isCheckingStatus state.
  // The HTTP POST that triggers the bulk send completes (flipping isSending→false)
  // well before the backend finishes dispatching all WhatsApp messages and emits
  // the 'done' socket event. If the listener were tied to isSending, React's
  // cleanup would remove it the moment the HTTP call finishes — before 'done'
  // ever arrives. Instead we keep the listener alive for the full component
  // lifetime and gate it with awaitingDoneRef, which stays true from handleSend
  // until the event is consumed.

  useEffect(() => {
    const handleDone = (data: any) => {
      // Ignore spurious 'done' events emitted by unrelated workflows
      if (!awaitingDoneRef.current) return;
      awaitingDoneRef.current = false; // consume — one response per send

      console.log('[WhatsApp] Socket done event received:', data);

      // Backend emits: { message: "done", Tlogs: "id1,id2,id3", ... }
      const tlogs: string = (data?.Tlogs || data?.tlogs || '').toString().trim();
      if (!tlogs) {
        console.warn('[WhatsApp] done event missing Tlogs — skipping status check');
        return;
      }

      pendingTlogsRef.current = tlogs;

      // Clear any previously scheduled check before scheduling a new one
      if (statusCheckTimerRef.current) clearTimeout(statusCheckTimerRef.current);

      statusCheckTimerRef.current = setTimeout(() => {
        fetchMessageStatus(tlogs);
      }, STATUS_CHECK_DELAY_MS);
    };

    addListener('done', handleDone);

    return () => {
      removeListener('done', handleDone);
    };
    // Empty deps: register once on mount, remove on unmount. fetchMessageStatus is
    // stable (useCallback with [toast]) so capturing it via closure is safe here.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // FcountRes socket listener — backend emits this after processing crmuiwhatsappmessagestatus.
  // Payload: { Fcount: N, ... }  Gated by awaitingFcountRef.
  useEffect(() => {
    const handleFcountRes = (data: any) => {
      if (!awaitingFcountRef.current) return;
      awaitingFcountRef.current = false;
      setIsCheckingStatus(false);
      pendingTlogsRef.current = null;

      console.log('[WhatsApp] FcountRes received:', data);

      const totalMessages = totalMessagesRef.current;
      const rawFcount = data?.Fcount ?? data?.fcount ?? '0';
      const failed = Math.max(0, parseInt(String(rawFcount), 10) || 0);
      const success = Math.max(0, totalMessages - failed);

      const isSingle = totalMessages === 1;

      if (failed === 0) {
        toast({
          title: isSingle ? 'Message Delivered' : 'Messages Delivered',
          description: isSingle
            ? 'WhatsApp message sent successfully.'
            : `All ${totalMessages} WhatsApp messages sent successfully.`,
          duration: 8000,
        });
      } else if (success === 0) {
        toast({
          title: isSingle ? 'Message Failed' : 'Messages Failed',
          description: isSingle
            ? 'The WhatsApp message failed to deliver.'
            : `All ${totalMessages} WhatsApp messages failed to deliver.`,
          variant: 'destructive',
          duration: 8000,
        });
      } else {
        // Partial delivery implies totalMessages >= 2, so "messages" is always correct here.
        toast({
          title: 'Partial Delivery',
          description: `${success} of ${totalMessages} messages sent successfully, ${failed} failed.`,
          variant: 'destructive',
          duration: 8000,
        });
      }
    };

    addListener('FcountRes', handleFcountRes);
    return () => removeListener('FcountRes', handleFcountRes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // ─── Dialog open/close lifecycle ─────────────────────────────────────────

  useEffect(() => {
    if (open) {
      fetchTemplates();
    } else {
      // Reset all form state when dialog closes
      setMessageBox('');
      setTemplateType('');
      setFile(null);
      setTemplateFileUrl(null);
      setTemplateFileData(null);
      setSelectedTemplateObj(null);

      // Clean up any in-flight status check so it still fires (timer runs even
      // after the dialog closes — we only clear it if the user force-closes
      // during the wait AND we want to cancel, but here we let it proceed so
      // the toast still appears). Only clear if component is truly unmounting.
    }
  }, [open]);

  // Cleanup timer on unmount
  useEffect(() => {
    return () => {
      if (statusCheckTimerRef.current) clearTimeout(statusCheckTimerRef.current);
    };
  }, []);

  // ─── Template fetching ────────────────────────────────────────────────────

  const fetchTemplates = async () => {
    setIsLoadingTemplates(true);
    try {
      const fd = new FormData();
      fd.append("action", "getdetails");

      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) throw new Error(`Failed to fetch templates: ${response.status}`);

      const resText = await response.text();
      let data;
      try { data = JSON.parse(resText); } catch (err) { data = resText; }

      let parsed: any[] = [];
      if (Array.isArray(data)) parsed = data;
      else if (data && typeof data.data === 'string') {
        try { parsed = JSON.parse(data.data); } catch (e) { }
      } else if (data && Array.isArray(data.data)) {
        parsed = data.data;
      } else if (data && data.Out && data.Out.Data) {
        try { parsed = JSON.parse(data.Out.Data); } catch (e) { }
      } else if (Array.isArray(data) && data[0] && data[0].Out && typeof data[0].Out.Data === 'string') {
        try { parsed = JSON.parse(data[0].Out.Data); } catch (e) { }
      }

      // Filter out empty placeholder objects from backend
      if (Array.isArray(parsed)) {
        parsed = parsed.filter((t: any) => t && Object.keys(t).length > 0 && (t.TemplateName || t.templatename || t.rowID || t.TemplateType || t.templatetype));
      }

      setTemplates(parsed || []);
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: "Failed to load templates.",
        variant: "destructive"
      });
    } finally {
      setIsLoadingTemplates(false);
    }
  };

  // ─── Template selection ───────────────────────────────────────────────────

  const handleTemplateChange = (val: string) => {
    setTemplateType(val);
    setFile(null);
    if (val !== 'custom') {
      const tmpl = templates.find(t => (t.id || t.rowID) === val);
      setSelectedTemplateObj(tmpl || null);
      if (tmpl) {
        setMessageBox(tmpl.templatemessage || tmpl.TemplateMessage || tmpl.message || '');
        const fileUrlStr = tmpl.TemplateFileURL || tmpl.templatefileurl || tmpl.fileurl || tmpl.FileUrl || tmpl.fileUrl || tmpl.file_url || tmpl.upload_file || tmpl.uploadfile || tmpl.UploadFile || tmpl.file || tmpl.File || tmpl.url || tmpl.Url || tmpl.mediaurl || tmpl.MediaUrl || tmpl.media_url || tmpl.templatefile || tmpl.TemplateFile || '';
        const fileDataStr = tmpl.filedata || tmpl.FileData || tmpl.file_data || tmpl.TemplateFileData || tmpl.templatefiledata || '';
        setTemplateFileUrl(fileUrlStr || null);
        setTemplateFileData(fileDataStr || null);
      } else {
        setMessageBox('');
        setTemplateFileUrl(null);
        setTemplateFileData(null);
      }
    } else {
      setSelectedTemplateObj(null);
      setMessageBox('');
      setTemplateFileUrl(null);
      setTemplateFileData(null);
    }
  };

  // ─── File type helper ─────────────────────────────────────────────────────

  const getFileType = (f: File | null) => {
    if (!f) return 'none';
    const mime = f.type.toLowerCase();
    if (mime === 'application/pdf') return 'pdf';
    if (mime.startsWith('image/')) return 'image';
    return 'unknown';
  };

  // ─── Send handler ─────────────────────────────────────────────────────────

  const handleSend = async () => {
    if (!isAllSelected && selectedLeadIds.length === 0) {
      toast({
        title: source === 'patients' ? "No patients selected" : "No leads selected",
        description: "Please select at least one record to send a message.",
        variant: "destructive"
      });
      return;
    }

    if (!messageBox.trim()) {
      toast({
        title: "Empty Message",
        description: "Message cannot be empty.",
        variant: "destructive"
      });
      return;
    }

    if (messageBox.length > MAX_CHARS) {
      toast({
        title: "Message Too Long",
        description: `Message exceeds ${MAX_CHARS} characters.`,
        variant: "destructive"
      });
      return;
    }

    // Signal the permanent socket listener that the next 'done' event belongs
    // to this send session. Must be set before the async call so it is true
    // if the socket fires before setIsSending(true) propagates.
    awaitingDoneRef.current = true;
    setIsSending(true);
    try {
      if (!templateType || templateType === 'custom') {
        // Custom message logic (No template selected)
        const fd = new FormData();
        fd.append("selectedleadrows", isAllSelected ? "All" : selectedLeadIds.join(','));
        fd.append("messageBox", messageBox);
        fd.append("templateType", "");
        fd.append("messagetemplate", "");
        fd.append("socket_id", "");
        fd.append("userEmail", readLoggedInUserEmail());
        fd.append("source", source);

        if (file) {
          fd.append("messageType", "media");
          fd.append("fileType", getFileType(file));
          fd.append("upload_file[]", file);
        } else {
          fd.append("messageType", "text");
          fd.append("fileType", "none");
        }

        const token = getJwtToken();
        const targetWorkflow = `${WORKFLOW_URL}/wf-crm-leadswhatsapppopupmain`;

        const response = await fetch(targetWorkflow, {
          method: "POST",
          body: fd,
          headers: token ? { Authorization: `Bearer ${token}` } : undefined,
        });

        if (!response.ok) {
          throw new Error(`Failed to send: ${response.status}`);
        }
      } else {
        // Template selected logic
        const payload: any = {
          selectedleadrows: isAllSelected ? "All" : selectedLeadIds.join(','),
          messageBox: messageBox,
          source: source,
        };

        const backendTemplateType = (selectedTemplateObj?.templatetype || selectedTemplateObj?.TemplateType || selectedTemplateObj?.type || 'text').toLowerCase();
        const isMediaTemplate = backendTemplateType === 'media' || backendTemplateType === 'media template';

        if (!isMediaTemplate) {
          payload.templatetype = "text";
          payload.messageType = "text";
          payload.filedata = "";
        } else {
          payload.templatetype = "media";
          payload.messageType = "media";

          if (file) {
            payload.fileType = getFileType(file);
            payload.filetype = getFileType(file);
            payload.filedata = file;
          } else if (templateFileData || templateFileUrl) {
            let backendFileType = selectedTemplateObj?.filetype || selectedTemplateObj?.FileType || selectedTemplateObj?.file_type;
            if (!backendFileType) {
              let ext = templateFileUrl?.split('.').pop()?.toLowerCase() || '';
              backendFileType = 'image';
              if (ext === 'pdf') backendFileType = 'pdf';
              else if (['mp4', 'mov', 'avi'].includes(ext)) backendFileType = 'video';
            }
            payload.fileType = backendFileType;
            payload.filetype = backendFileType;
            payload.filedata = templateFileData || templateFileUrl || "";
          } else {
            payload.fileType = "none";
            payload.filetype = "none";
            payload.filedata = "";
          }
        }

        const { error } = await postToWorkflow<any>(
          "wf-crm-templatewhatsappmessage",
          payload
        );

        if (error) {
          throw new Error(error);
        }
      }

      // ── Interim toast — dialog closes immediately; final status toast fires
      //    ~7 seconds later when the socket 'done' event is received and the
      //    status workflow responds with Fcount.
      // Recipient count is known here except under select-all, where the backend
      // resolves "All" server-side — fall back to the generic plural in that case.
      const queuedIsSingle = !isAllSelected && selectedLeadIds.length === 1;
      toast({
        title: queuedIsSingle ? "Message Queued" : "Messages Queued",
        description: queuedIsSingle
          ? "WhatsApp message is being sent. Delivery status will update in a few seconds."
          : "WhatsApp messages are being sent. Delivery status will update in a few seconds.",
        duration: 5000,
      });

      // Reset form
      setMessageBox('');
      setTemplateType('');
      setFile(null);
      onOpenChange(false);
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: e.message || "Failed to send message.",
        variant: "destructive"
      });
    } finally {
      setIsSending(false);
    }
  };

  // ─── Render ───────────────────────────────────────────────────────────────

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-2xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl [&>button]:hidden">
        <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-6 py-4 text-left">
          <DialogTitle className="registration-form-title">Send WhatsApp Message</DialogTitle>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-6 bg-background">
          <p className="text-sm text-muted-foreground">
            You are about to send a message to {isAllSelected ? "all" : "the selected"} lead{selectedLeadIds.length !== 1 || isAllSelected ? 's' : ''}.
          </p>

          <div className="space-y-2">
            <label className="text-sm font-medium">Message Template:</label>
            <Select value={templateType} onValueChange={handleTemplateChange}>
              <SelectTrigger>
                <SelectValue placeholder={isLoadingTemplates ? "Loading templates..." : "-- Select a message --"} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="custom">Custom Message</SelectItem>
                {templates.map((tmpl, idx) => {
                  const id = tmpl.id || tmpl.rowID || String(idx);
                  const name = tmpl.templatename || tmpl.TemplateName || tmpl.name || `Template ${idx + 1}`;
                  return (
                    <SelectItem key={id} value={id}>
                      {name.length > 50 ? name.substring(0, 50) + '...' : name}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Message Preview:</label>
            <div className="rounded-md border border-border bg-[#f7f9ff] overflow-hidden">
              <div className="bg-[#eef2fb] px-4 py-3 text-sm text-[#3a4a6b] font-semibold border-b border-dashed border-[#c5d0e8]">
                Hello Name,
              </div>
              <Textarea
                className="w-full border-none rounded-none focus-visible:ring-0 focus-visible:ring-offset-0 bg-transparent min-h-[100px] resize-y"
                placeholder="Select a template above or type your message here..."
                value={messageBox}
                onChange={(e) => setMessageBox(e.target.value)}
              />
              <div className="bg-[#eef2fb] px-4 py-3 text-sm text-[#3a4a6b] border-t border-dashed border-[#c5d0e8]">
                <p>Thank you,</p>
                <p>Baines International Healthcare</p>
              </div>
            </div>
            <div className="text-right text-xs text-muted-foreground mt-1">
              {messageBox.length} / {MAX_CHARS} characters
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-sm font-medium">Upload File:</label>
            <div className="border-2 border-dashed border-border rounded-md p-6 text-center bg-muted/20">
              {file ? (
                <div className="flex items-center justify-center gap-2">
                  <span className="text-sm font-medium text-primary">{file.name}</span>
                  <Button variant="ghost" size="sm" onClick={() => setFile(null)} className="h-6 px-2 text-destructive">Remove</Button>
                </div>
              ) : templateFileUrl ? (
                <div className="flex flex-col items-center gap-2">
                  <div className="flex items-center justify-center gap-2">
                    <span className="text-sm font-medium text-primary max-w-[250px] truncate" title={templateFileUrl}>
                      Template Media: {templateFileUrl.split('/').pop() || 'File'}
                    </span>
                    <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                      Upload Different File
                    </Button>
                  </div>
                </div>
              ) : (
                <div className="flex flex-col items-center gap-2">
                  <span className="text-sm text-muted-foreground">Drop Here!</span>
                  <Button type="button" variant="outline" onClick={() => fileInputRef.current?.click()}>
                    Choose File
                  </Button>
                </div>
              )}
              <input
                type="file"
                ref={fileInputRef}
                className="hidden"
                accept="application/pdf,image/jpeg,image/png,image/gif,image/webp"
                onChange={(e) => {
                  if (e.target.files && e.target.files.length > 0) {
                    setFile(e.target.files[0]);
                  }
                }}
              />
              <p className="text-xs text-muted-foreground mt-3">Allowed: PDF or Image (JPG, PNG, GIF, WEBP)</p>
            </div>
          </div>
        </div>

        <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="btn-coral-outline min-w-[100px] text-sm"
            onClick={() => onOpenChange(false)}
            disabled={isSending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="btn-coral min-w-[100px] text-sm"
            onClick={handleSend}
            disabled={isSending || isCheckingStatus}
          >
            {isSending ? 'Sending...' : isCheckingStatus ? 'Checking delivery...' : 'Send Message'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
