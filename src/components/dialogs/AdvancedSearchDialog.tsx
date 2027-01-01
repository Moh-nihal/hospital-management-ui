import { useState } from 'react';
import { X, Calendar, Search } from 'lucide-react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

interface AdvancedSearchDialogProps {
  trigger: React.ReactNode;
}

const AdvancedSearchDialog = ({ trigger }: AdvancedSearchDialogProps) => {
  const [patientName, setPatientName] = useState('');
  const [createdOn, setCreatedOn] = useState('');
  const [type, setType] = useState('');

  return (
    <Dialog>
      <DialogTrigger asChild>
        {trigger}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[500px] bg-card">
        <DialogHeader>
          <DialogTitle className="text-lg font-semibold text-foreground">Advanced Search</DialogTitle>
        </DialogHeader>
        
        <div className="space-y-6 py-4">
          {/* Patient Name */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-muted-foreground">Patient Name</label>
            <div className="relative">
              <Input
                placeholder="Search"
                value={patientName}
                onChange={(e) => setPatientName(e.target.value)}
                className="bg-background border-border"
              />
            </div>
          </div>

          {/* Created On */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-muted-foreground">Created On</label>
            <div className="relative">
              <Calendar className="absolute left-3 top-1/2 transform -translate-y-1/2 w-4 h-4 text-muted-foreground" />
              <Input
                placeholder="Created On"
                value={createdOn}
                onChange={(e) => setCreatedOn(e.target.value)}
                className="pl-10 bg-background border-border"
              />
            </div>
          </div>

          {/* Type */}
          <div className="space-y-2">
            <label className="text-sm font-medium text-muted-foreground">Type</label>
            <Input
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="bg-background border-border"
            />
          </div>

          {/* Find Button */}
          <div className="flex justify-end pt-4">
            <Button variant="outline" className="gap-2">
              Find
              <Search className="w-4 h-4" />
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default AdvancedSearchDialog;
