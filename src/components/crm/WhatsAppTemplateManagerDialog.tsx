import { useState, useRef, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Plus, Trash2, Edit2, ArrowLeft } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { WORKFLOW_URL } from '@/config';
import { getJwtToken } from '@/lib/authService';

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function WhatsAppTemplateManagerDialog({ open, onOpenChange }: Props) {
  const { toast } = useToast();
  
  // Views: 'list' or 'create'
  const [view, setView] = useState<'list' | 'create'>('list');
  const [isSaving, setIsSaving] = useState(false);
  
  // Create Form State
  const [templateName, setTemplateName] = useState('');
  const [templateMessage, setTemplateMessage] = useState('');
  const [templateType, setTemplateType] = useState('text');
  const [file, setFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [existingFileUrl, setExistingFileUrl] = useState<string | null>(null);
  const [existingFileData, setExistingFileData] = useState<string | null>(null);
  const [editingTemplateId, setEditingTemplateId] = useState<string | null>(null);
  const [editingTemplateInternalId, setEditingTemplateInternalId] = useState<string | null>(null);

  const [templates, setTemplates] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(false);

  const fetchTemplates = async () => {
    setIsLoading(true);
    try {
      const fd = new FormData();
      fd.append("action", "getdetails");
      
      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) {
        throw new Error(`Failed to fetch templates: ${response.status}`);
      }

      const resText = await response.text();
      let data;
      try {
        data = JSON.parse(resText);
      } catch (err) {
        data = resText;
      }
      
      let parsed: any[] = [];
      if (Array.isArray(data)) parsed = data;
      else if (data && typeof data.data === 'string') {
        try { parsed = JSON.parse(data.data); } catch(e){}
      } else if (data && Array.isArray(data.data)) {
        parsed = data.data;
      } else if (data && data.Out && data.Out.Data) {
        try { parsed = JSON.parse(data.Out.Data); } catch(e){}
      } else if (Array.isArray(data) && data[0] && data[0].Out && typeof data[0].Out.Data === 'string') {
        try { parsed = JSON.parse(data[0].Out.Data); } catch(e){}
      }
      
      // Filter out empty placeholder objects from backend
      if (Array.isArray(parsed)) {
        parsed = parsed.filter((t: any) => t && Object.keys(t).length > 0 && (t.TemplateName || t.rowID || t.TemplateType));
      }

      setTemplates(parsed || []);
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: e.message || "Failed to fetch templates.",
        variant: "destructive"
      });
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (open && view === 'list') {
      fetchTemplates();
    }
  }, [open, view]);

  const handleSave = async () => {
    if (!templateName.trim() || !templateMessage.trim() || !templateType) {
      toast({
        title: "Missing Fields",
        description: "Please fill out all required fields.",
        variant: "destructive"
      });
      return;
    }

    if (templateType === 'media' && !file && !existingFileUrl) {
      toast({
        title: "Missing File",
        description: "Please upload a media file.",
        variant: "destructive"
      });
      return;
    }

    setIsSaving(true);
    try {
      const fd = new FormData();
      const isUpdate = !!editingTemplateId;
      fd.append("action", isUpdate ? "updatetemplate" : "addtemplate");
      if (isUpdate) {
        fd.append("rowID", editingTemplateId);
        if (editingTemplateInternalId) {
          fd.append("TemplateID", editingTemplateInternalId);
        }
      }
      
      fd.append("templatename", templateName);
      fd.append("templatemessage", templateMessage);
      fd.append("templatetype", templateType);

      if (templateType === 'media') {
        if (file) {
          fd.append("upload_file[]", file);
          let ftype = 'image';
          if (file.type === 'application/pdf') ftype = 'pdf';
          fd.append("filetype", ftype);
        } else if (existingFileData && isUpdate) {
          // If updating and not uploading a new file, pass the existing filedata (the ID, not the URL)
          fd.append("filedata", existingFileData);
          let ext = existingFileUrl?.split('.').pop()?.toLowerCase() || '';
          let ftype = 'image';
          if (ext === 'pdf') ftype = 'pdf';
          fd.append("filetype", ftype);
        }
      }

      const token = getJwtToken();
      
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) {
        throw new Error(`Failed to save template: ${response.status}`);
      }

      const resText = await response.text();
      let data: any;
      try {
        data = JSON.parse(resText);
      } catch (err) {
        data = resText;
      }

      if (resText.includes("TemplateWithThisNameAlreadyExist")) {
        toast({
          title: "Template Name Exists",
          description: "A template with this name already exists. Please choose another name.",
          variant: "destructive"
        });
        setIsSaving(false);
        return; // Don't close or reset form
      }

      toast({
        title: editingTemplateId ? "Template Updated" : "Template Saved",
        description: editingTemplateId ? "The WhatsApp template has been updated successfully." : "The WhatsApp template has been created successfully.",
      });
      
      // Reset & go back
      setTemplateName('');
      setTemplateMessage('');
      setTemplateType('text');
      setFile(null);
      setExistingFileUrl(null);
      setExistingFileData(null);
      setEditingTemplateId(null);
      setEditingTemplateInternalId(null);
      setView('list');
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: e.message || "Failed to save template.",
        variant: "destructive"
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Are you sure you want to delete this template?")) return;
    try {
      const fd = new FormData();
      fd.append("action", "deletetemplate");
      fd.append("rowID", id);

      const token = getJwtToken();
      const response = await fetch(`${WORKFLOW_URL}/wf-crm-leadswhatsapptemplate`, {
        method: "POST",
        body: fd,
        headers: token ? { Authorization: `Bearer ${token}` } : undefined,
      });

      if (!response.ok) throw new Error(`Failed to delete: ${response.status}`);
      
      toast({
        title: "Template Deleted",
        description: "The template has been deleted successfully.",
      });
      fetchTemplates();
    } catch (e: any) {
      console.error(e);
      toast({
        title: "Error",
        description: e.message || "Failed to delete template.",
        variant: "destructive"
      });
    }
  };

  return (
    <Dialog open={open} onOpenChange={(val) => {
      onOpenChange(val);
      if (!val) setView('list');
    }}>
      <DialogContent className="flex h-[650px] max-h-[92vh] w-[calc(100vw-1.5rem)] max-w-3xl flex-col gap-0 overflow-hidden p-0 sm:rounded-xl">
        <DialogHeader className="flex-shrink-0 space-y-0 border-b border-border px-6 py-4 text-left">
          <div className="flex items-center gap-3">
            {view === 'create' && (
              <Button variant="ghost" size="icon" onClick={() => {
                setView('list');
                setEditingTemplateId(null);
                setTemplateName('');
                setTemplateMessage('');
                setTemplateType('text');
                setFile(null);
                setExistingFileUrl(null);
                setExistingFileData(null);
                setEditingTemplateInternalId(null);
              }} className="-ml-2 h-8 w-8">
                <ArrowLeft className="h-4 w-4" />
              </Button>
            )}
            <DialogTitle className="registration-form-title">
              {view === 'list' ? 'Manage WhatsApp Templates' : (editingTemplateId ? 'Edit Template' : 'Add New Template')}
            </DialogTitle>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-y-auto bg-background">
          {view === 'list' ? (
            <div className="p-6 space-y-4">
              <div className="flex justify-between items-center">
                <p className="text-sm text-muted-foreground">View and manage your WhatsApp message templates.</p>
                <Button 
                  onClick={() => setView('create')} 
                  className="gap-2"
                >
                  <Plus className="h-4 w-4" />
                  Add Template
                </Button>
              </div>

              <div className="border border-border rounded-md overflow-hidden">
                <table className="w-full text-sm text-left">
                  <thead className="bg-muted text-muted-foreground border-b border-border">
                    <tr>
                      <th className="px-4 py-3 font-medium">Template Name</th>
                      <th className="px-4 py-3 font-medium">Type</th>
                      <th className="px-4 py-3 font-medium text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {isLoading && (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center">
                          <div className="inline-block animate-spin rounded-full h-6 w-6 border-b-2 border-primary"></div>
                        </td>
                      </tr>
                    )}
                    {!isLoading && templates.length === 0 && (
                      <tr>
                        <td colSpan={3} className="px-4 py-8 text-center text-muted-foreground">
                          No templates found.
                        </td>
                      </tr>
                    )}
                    {!isLoading && templates.map((t, idx) => (
                      <tr key={t.id || t.rowID || idx} className="border-b border-border last:border-b-0 hover:bg-muted/50 transition-colors">
                        <td className="px-4 py-3 font-medium">{t.templatename || t.TemplateName || t.name || '-'}</td>
                        <td className="px-4 py-3">
                          <span className="capitalize">{t.templatetype || t.TemplateType || t.type || '-'}</span>
                        </td>
                        <td className="px-4 py-3 text-right space-x-2">
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => {
                            setEditingTemplateId(t.id || t.rowID);
                            setEditingTemplateInternalId(t.TemplateID || t.templateid || t.templateID || t.template_id || '');
                            setTemplateName(t.templatename || t.TemplateName || t.name || '');
                            setTemplateMessage(t.templatemessage || t.TemplateMessage || t.message || '');
                            const backendType = t.templatetype || t.TemplateType || t.type || '';
                            setTemplateType(backendType.toLowerCase() === 'textonly' ? 'text' : (backendType || 'text'));
                            
                            // Try multiple variations of file URL keys
                            const fileUrlStr = t.TemplateFileURL || t.templatefileurl || t.fileurl || t.FileUrl || t.fileUrl || t.file_url || t.upload_file || t.uploadfile || t.UploadFile || t.file || t.File || t.url || t.Url || t.mediaurl || t.MediaUrl || t.media_url || t.templatefile || t.TemplateFile || '';
                            const fileDataStr = t.filedata || t.FileData || t.file_data || t.TemplateFileData || t.templatefiledata || '';
                            setExistingFileUrl(fileUrlStr);
                            setExistingFileData(fileDataStr);
                            console.log("Editing Template Data:", t, "Extracted File URL:", fileUrlStr, "Extracted File Data:", fileDataStr);
                            
                            setFile(null); // Force upload new if media
                            setView('create');
                          }}>
                            <Edit2 className="h-4 w-4" />
                          </Button>
                          <Button variant="ghost" size="icon" className="h-8 w-8 text-coral hover:bg-coral/10 hover:text-coral" onClick={() => handleDelete(t.id || t.rowID)}>
                            <Trash2 className="h-4 w-4" />
                          </Button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="p-6 space-y-6">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium">Template Name<span className="text-destructive">*</span></label>
                  <Input 
                    value={templateName}
                    onChange={(e) => setTemplateName(e.target.value)}
                    placeholder="e.g. appointment reminder"
                  />
                </div>

                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium">Template Type<span className="text-destructive">*</span></label>
                  <Select value={templateType} onValueChange={setTemplateType} disabled={!!editingTemplateId}>
                    <SelectTrigger>
                      <SelectValue placeholder="Select type" />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="text">Text Only</SelectItem>
                      <SelectItem value="media">Media / File</SelectItem>
                    </SelectContent>
                  </Select>
                </div>

                {templateType === 'media' && (
                  <div className="space-y-2 md:col-span-2">
                    <label className="text-sm font-medium">Upload File<span className="text-destructive">*</span></label>
                    <div className="border-2 border-dashed border-border rounded-md p-6 text-center bg-muted/20">
                      {file ? (
                        <div className="flex items-center justify-center gap-2">
                          <span className="text-sm font-medium text-primary">{file.name}</span>
                          <Button variant="ghost" size="sm" onClick={() => setFile(null)} className="h-6 px-2 text-destructive">Remove New File</Button>
                        </div>
                      ) : existingFileUrl ? (
                        <div className="flex flex-col items-center gap-2">
                          <div className="flex items-center justify-center gap-2">
                            <span className="text-sm font-medium text-primary max-w-[250px] truncate" title={existingFileUrl}>
                              Current File: {existingFileUrl.split('/').pop() || 'Existing Media'}
                            </span>
                            <Button type="button" variant="outline" size="sm" onClick={() => fileInputRef.current?.click()}>
                              Upload New File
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
                )}

                <div className="space-y-2 md:col-span-2">
                  <label className="text-sm font-medium">Message<span className="text-destructive">*</span></label>
                  <Textarea
                    className="min-h-[120px]"
                    placeholder="Type the message template here..."
                    value={templateMessage}
                    onChange={(e) => setTemplateMessage(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-shrink-0 justify-end gap-3 border-t border-border bg-background px-6 py-4">
          <Button
            type="button"
            variant="outline"
            className="min-w-[100px] text-sm"
            onClick={() => {
              if (view === 'create') setView('list');
              else onOpenChange(false);
            }}
            disabled={isSaving}
          >
            {view === 'create' ? 'Cancel' : 'Close'}
          </Button>
          {view === 'create' && (
            <Button
              type="button"
              className="min-w-[100px] text-sm"
              onClick={handleSave}
              disabled={isSaving}
            >
              {isSaving ? 'Saving...' : (editingTemplateId ? 'Update Template' : 'Save Template')}
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
