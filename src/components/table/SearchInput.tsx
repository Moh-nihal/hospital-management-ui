import { Search } from 'lucide-react';
import { cn } from '@/lib/utils';

interface SearchInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  /** Override input text size (default `text-sm`). */
  inputTextClassName?: string;
  /** Width class for the input (default `w-[180px]`). */
  inputWidthClassName?: string;
  className?: string;
}

const SearchInput = ({
  value,
  onChange,
  placeholder = 'Find',
  inputTextClassName = 'text-sm',
  inputWidthClassName = 'w-[180px]',
  className,
}: SearchInputProps) => {
  return (
    <div className={cn('relative', className)}>
      <input
        type="text"
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
        className={cn(
          'pl-4 pr-10 py-2 border border-border rounded-md bg-card focus:outline-none focus:ring-2 focus:ring-coral/20 focus:border-coral transition-all',
          inputWidthClassName,
          inputTextClassName,
        )}
      />
      <Search className="absolute right-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
    </div>
  );
};

export default SearchInput;
