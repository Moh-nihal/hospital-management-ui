import React from 'react';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { type LabWorklistGroup } from '@/lib/labWorklistWorkflow';

interface LabWorklistFilterProps {
  groups: LabWorklistGroup[];
  selectedDepartment: string;
  setSelectedDepartment: (dept: string) => void;
  selectedTest: string;
  setSelectedTest: (test: string) => void;
}

const LabWorklistFilter: React.FC<LabWorklistFilterProps> = ({
  groups,
  selectedDepartment,
  setSelectedDepartment,
  selectedTest,
  setSelectedTest,
}) => {
  return (
    <div className="bg-white rounded-xl shadow-sm border border-slate-200 p-3.5 flex gap-12 items-center">
      <div className="flex-1 flex items-center gap-4">
        <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest whitespace-nowrap">Department</span>
        <Select value={selectedDepartment} onValueChange={setSelectedDepartment}>
          <SelectTrigger className="w-full h-8 border-slate-200 text-sm font-bold text-slate-800">
            <SelectValue placeholder="Select Department" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Select</SelectItem>
            {groups.map(group => (
              <SelectItem key={group.name} value={group.name}>{group.name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex-1 flex items-center gap-4">
        <span className="text-[11px] font-black text-slate-600 uppercase tracking-widest whitespace-nowrap">Group</span>
        <Select value={selectedTest} onValueChange={setSelectedTest}>
          <SelectTrigger className="w-full h-9 border-slate-200 text-sm font-bold text-slate-800">
            <SelectValue placeholder="Select Group" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">Select</SelectItem>
            {/* Flatten all unique groupNames for the global group filter */}
            {Array.from(new Set(groups.flatMap(g => g.parameters).map(p => (p.groupName || '').trim()).filter(Boolean))).map(name => (
              <SelectItem key={name} value={name}>{name}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
};

export default LabWorklistFilter;
