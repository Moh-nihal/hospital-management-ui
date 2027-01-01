import * as React from "react";
import { Check, ChevronDown } from "lucide-react";

import { cn } from "@/lib/utils";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "@/components/ui/command";
import {
  DEFAULT_PHONE_COUNTRY_ISO,
  PHONE_COUNTRIES,
  formatPhoneForStorage,
  getPhoneCountry,
  getPhoneCountryHint,
  parseStoredPhone,
  type PhoneCountry,
  validateNationalPhoneNumber,
} from "@/lib/phoneCountries";

function CountryFlag({ iso2, className }: { iso2: string; className?: string }) {
  const code = iso2.toLowerCase();
  const [failed, setFailed] = React.useState(false);

  if (failed) {
    return (
      <span
        className={cn(
          "inline-flex h-3.5 w-5 items-center justify-center rounded-sm bg-muted text-[10px] font-medium uppercase text-muted-foreground",
          className,
        )}
        aria-hidden
      >
        {iso2.slice(0, 2)}
      </span>
    );
  }

  return (
    <img
      src={`https://flagcdn.com/24x18/${code}.png`}
      srcSet={`https://flagcdn.com/48x36/${code}.png 2x`}
      width={20}
      height={15}
      alt=""
      className={cn("h-3.5 w-5 shrink-0 rounded-sm object-cover", className)}
      loading="lazy"
      onError={() => setFailed(true)}
    />
  );
}

export type PhoneInputProps = {
  id?: string;
  label?: string;
  required?: boolean;
  /** National number digits only (no country code). */
  value: string;
  countryIso?: string;
  defaultCountryIso?: string;
  onValueChange: (nationalNumber: string) => void;
  onCountryIsoChange?: (iso2: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Show validation hint for the selected country. */
  showHint?: boolean;
  /** When set, shows this error instead of running validation. */
  errorMessage?: string;
  /** Validate on blur and expose invalid state styling. */
  validateOnBlur?: boolean;
  onValidationChange?: (result: { valid: boolean; message?: string }) => void;
};

export function PhoneInput({
  id,
  label = "Phone",
  required = false,
  value,
  countryIso: countryIsoProp,
  defaultCountryIso = DEFAULT_PHONE_COUNTRY_ISO,
  onValueChange,
  onCountryIsoChange,
  placeholder = "Enter phone number",
  disabled = false,
  className,
  showHint = true,
  errorMessage: errorMessageProp,
  validateOnBlur = true,
  onValidationChange,
}: PhoneInputProps) {
  const [open, setOpen] = React.useState(false);
  const [internalCountryIso, setInternalCountryIso] = React.useState(defaultCountryIso);
  const [touched, setTouched] = React.useState(false);

  const countryIso = countryIsoProp ?? internalCountryIso;
  const country = getPhoneCountry(countryIso);
  const hint = getPhoneCountryHint(countryIso);

  const validation = React.useMemo(
    () => validateNationalPhoneNumber(countryIso, value),
    [countryIso, value],
  );

  const displayError =
    errorMessageProp ?? (touched && !validation.valid ? validation.message : undefined);

  React.useEffect(() => {
    onValidationChange?.(validation);
  }, [validation, onValidationChange]);

  const setCountry = (iso2: string) => {
    if (countryIsoProp === undefined) {
      setInternalCountryIso(iso2);
    }
    onCountryIsoChange?.(iso2);
    setOpen(false);
  };

  const maxDigits = React.useMemo(() => {
    const len = country.nationalLength ?? [4, 15];
    if (typeof len === "number") return len;
    return len[1];
  }, [country]);

  const handleNumberChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const digits = e.target.value.replace(/\D/g, "").slice(0, maxDigits);
    onValueChange(digits);
  };

  const handleBlur = () => {
    if (validateOnBlur) {
      setTouched(true);
    }
  };

  return (
    <div className={cn("space-y-1.5", className)}>
      {showHint && hint && !displayError && (
        <p className="text-xs text-muted-foreground">{hint}</p>
      )}
      {displayError && (
        <p className="text-xs text-destructive" role="alert">
          {displayError}
        </p>
      )}

      {label ? (
        <Label htmlFor={id} className="text-sm font-medium text-foreground">
          {label}
          {required ? <span className="text-destructive">*</span> : null}
        </Label>
      ) : null}

      <div
        className={cn(
          "flex h-10 w-full overflow-hidden rounded-md border bg-background text-sm shadow-sm transition-colors",
          displayError ? "border-destructive" : "border-input",
          disabled && "cursor-not-allowed opacity-50",
        )}
      >
        <Popover open={open} onOpenChange={setOpen} modal={false}>
          <PopoverTrigger asChild disabled={disabled}>
            <button
              type="button"
              className="flex h-full shrink-0 items-center gap-1.5 border-r border-input bg-muted/30 px-2.5 text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none"
              aria-label={`Country code ${country.dialCode}`}
            >
              <CountryFlag iso2={country.iso2} />
              <span className="font-medium tabular-nums">{country.dialCode}</span>
              <ChevronDown className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />
            </button>
          </PopoverTrigger>
          <PopoverContent
            className="z-[100] w-[min(100vw-2rem,22rem)] p-0"
            align="start"
            onOpenAutoFocus={(e) => e.preventDefault()}
          >
            <Command>
              <CommandInput placeholder="Search country..." />
              <CommandList
                className="max-h-[280px] overscroll-contain"
                onWheel={(e) => e.stopPropagation()}
                onTouchMove={(e) => e.stopPropagation()}
              >
                <CommandEmpty>No country found.</CommandEmpty>
                <CommandGroup className="overflow-visible">
                  {PHONE_COUNTRIES.map((item) => (
                    <CountryCommandItem
                      key={item.iso2}
                      country={item}
                      selected={item.iso2 === countryIso}
                      onSelect={() => setCountry(item.iso2)}
                    />
                  ))}
                </CommandGroup>
              </CommandList>
            </Command>
          </PopoverContent>
        </Popover>

        <input
          id={id}
          type="tel"
          inputMode="numeric"
          autoComplete="tel-national"
          disabled={disabled}
          value={value}
          onChange={handleNumberChange}
          onBlur={handleBlur}
          placeholder={placeholder}
          className="min-w-0 flex-1 bg-transparent px-3 py-2 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed"
          aria-invalid={Boolean(displayError)}
          aria-describedby={displayError ? `${id}-error` : hint ? `${id}-hint` : undefined}
        />
      </div>
    </div>
  );
}

function CountryCommandItem({
  country,
  selected,
  onSelect,
}: {
  country: PhoneCountry;
  selected: boolean;
  onSelect: () => void;
}) {
  return (
    <CommandItem
      value={`${country.name} ${country.nativeName ?? ""} ${country.dialCode}`}
      onSelect={onSelect}
      className="flex items-center gap-2 py-2.5"
    >
      <CountryFlag iso2={country.iso2} />
      <span className="min-w-0 flex-1 truncate">
        <span className="font-medium">{country.name}</span>
        {country.nativeName ? (
          <span className="text-muted-foreground"> ({country.nativeName})</span>
        ) : null}
      </span>
      <span className="shrink-0 tabular-nums text-muted-foreground">{country.dialCode}</span>
      {selected ? <Check className="ml-1 h-4 w-4 shrink-0 text-primary" /> : null}
    </CommandItem>
  );
}

export { validateNationalPhoneNumber, formatPhoneForStorage, parseStoredPhone };
