export type PhoneCountry = {
  iso2: string;
  name: string;
  nativeName?: string;
  dialCode: string;
  /** Expected national number length(s), inclusive. */
  nationalLength?: number | [number, number];
  /** When set, national digits must match (after stripping non-digits). */
  pattern?: RegExp;
  hint?: string;
};

export const DEFAULT_PHONE_COUNTRY_ISO = "IN";

export const PHONE_COUNTRIES: PhoneCountry[] = [
  {
    iso2: "IN",
    name: "India",
    nativeName: "भारत",
    dialCode: "+91",
    nationalLength: 10,
    pattern: /^[6-9]\d{9}$/,
    hint: "Enter a valid 10-digit Indian mobile number (starts with 6-9)",
  },
  { iso2: "US", name: "United States", dialCode: "+1", nationalLength: 10, hint: "Enter a valid 10-digit US phone number" },
  { iso2: "GB", name: "United Kingdom", dialCode: "+44", nationalLength: [10, 11], hint: "Enter a valid UK phone number" },
  { iso2: "CA", name: "Canada", dialCode: "+1", nationalLength: 10, hint: "Enter a valid 10-digit Canadian phone number" },
  { iso2: "AU", name: "Australia", dialCode: "+61", nationalLength: [9, 10], hint: "Enter a valid Australian phone number" },
  { iso2: "AE", name: "United Arab Emirates", nativeName: "الإمارات", dialCode: "+971", nationalLength: 9, hint: "Enter a valid 9-digit UAE mobile number" },
  { iso2: "SA", name: "Saudi Arabia", nativeName: "السعودية", dialCode: "+966", nationalLength: 9, hint: "Enter a valid 9-digit Saudi mobile number" },
  { iso2: "SG", name: "Singapore", dialCode: "+65", nationalLength: 8, hint: "Enter a valid 8-digit Singapore number" },
  { iso2: "MY", name: "Malaysia", dialCode: "+60", nationalLength: [9, 10], hint: "Enter a valid Malaysian phone number" },
  { iso2: "PK", name: "Pakistan", nativeName: "پاکستان", dialCode: "+92", nationalLength: 10, hint: "Enter a valid 10-digit Pakistani mobile number" },
  { iso2: "BD", name: "Bangladesh", nativeName: "বাংলাদেশ", dialCode: "+880", nationalLength: 10, hint: "Enter a valid Bangladeshi mobile number" },
  { iso2: "LK", name: "Sri Lanka", nativeName: "ශ්‍රී ලංකා", dialCode: "+94", nationalLength: 9, hint: "Enter a valid Sri Lankan mobile number" },
  { iso2: "NP", name: "Nepal", nativeName: "नेपाल", dialCode: "+977", nationalLength: 10, hint: "Enter a valid Nepalese mobile number" },
  { iso2: "CN", name: "China", nativeName: "中国", dialCode: "+86", nationalLength: 11, hint: "Enter a valid 11-digit Chinese mobile number" },
  { iso2: "JP", name: "Japan", nativeName: "日本", dialCode: "+81", nationalLength: [10, 11], hint: "Enter a valid Japanese phone number" },
  { iso2: "KR", name: "South Korea", nativeName: "대한민국", dialCode: "+82", nationalLength: [9, 10, 11], hint: "Enter a valid South Korean phone number" },
  { iso2: "HK", name: "Hong Kong", nativeName: "香港", dialCode: "+852", nationalLength: 8, hint: "Enter a valid 8-digit Hong Kong number" },
  { iso2: "TW", name: "Taiwan", nativeName: "台灣", dialCode: "+886", nationalLength: 9, hint: "Enter a valid Taiwanese mobile number" },
  { iso2: "TH", name: "Thailand", nativeName: "ไทย", dialCode: "+66", nationalLength: 9, hint: "Enter a valid Thai mobile number" },
  { iso2: "VN", name: "Vietnam", nativeName: "Việt Nam", dialCode: "+84", nationalLength: [9, 10], hint: "Enter a valid Vietnamese phone number" },
  { iso2: "PH", name: "Philippines", dialCode: "+63", nationalLength: 10, hint: "Enter a valid 10-digit Philippine mobile number" },
  { iso2: "ID", name: "Indonesia", dialCode: "+62", nationalLength: [9, 10, 11, 12], hint: "Enter a valid Indonesian mobile number" },
  { iso2: "NZ", name: "New Zealand", dialCode: "+64", nationalLength: [8, 9, 10], hint: "Enter a valid New Zealand phone number" },
  { iso2: "DE", name: "Germany", nativeName: "Deutschland", dialCode: "+49", nationalLength: [10, 11], hint: "Enter a valid German phone number" },
  { iso2: "FR", name: "France", dialCode: "+33", nationalLength: 9, hint: "Enter a valid 9-digit French phone number" },
  { iso2: "IT", name: "Italy", nativeName: "Italia", dialCode: "+39", nationalLength: [9, 10], hint: "Enter a valid Italian phone number" },
  { iso2: "ES", name: "Spain", nativeName: "España", dialCode: "+34", nationalLength: 9, hint: "Enter a valid 9-digit Spanish phone number" },
  { iso2: "NL", name: "Netherlands", nativeName: "Nederland", dialCode: "+31", nationalLength: 9, hint: "Enter a valid Dutch phone number" },
  { iso2: "BE", name: "Belgium", dialCode: "+32", nationalLength: 9, hint: "Enter a valid Belgian phone number" },
  { iso2: "CH", name: "Switzerland", nativeName: "Schweiz", dialCode: "+41", nationalLength: 9, hint: "Enter a valid Swiss phone number" },
  { iso2: "AT", name: "Austria", nativeName: "Österreich", dialCode: "+43", nationalLength: [10, 11], hint: "Enter a valid Austrian phone number" },
  { iso2: "SE", name: "Sweden", nativeName: "Sverige", dialCode: "+46", nationalLength: 9, hint: "Enter a valid Swedish phone number" },
  { iso2: "NO", name: "Norway", nativeName: "Norge", dialCode: "+47", nationalLength: 8, hint: "Enter a valid Norwegian phone number" },
  { iso2: "DK", name: "Denmark", nativeName: "Danmark", dialCode: "+45", nationalLength: 8, hint: "Enter a valid Danish phone number" },
  { iso2: "FI", name: "Finland", nativeName: "Suomi", dialCode: "+358", nationalLength: [9, 10], hint: "Enter a valid Finnish phone number" },
  { iso2: "PL", name: "Poland", nativeName: "Polska", dialCode: "+48", nationalLength: 9, hint: "Enter a valid Polish phone number" },
  { iso2: "PT", name: "Portugal", dialCode: "+351", nationalLength: 9, hint: "Enter a valid Portuguese phone number" },
  { iso2: "IE", name: "Ireland", dialCode: "+353", nationalLength: 9, hint: "Enter a valid Irish phone number" },
  { iso2: "GR", name: "Greece", nativeName: "Ελλάδα", dialCode: "+30", nationalLength: 10, hint: "Enter a valid Greek phone number" },
  { iso2: "TR", name: "Turkey", nativeName: "Türkiye", dialCode: "+90", nationalLength: 10, hint: "Enter a valid Turkish mobile number" },
  { iso2: "RU", name: "Russia", nativeName: "Россия", dialCode: "+7", nationalLength: 10, hint: "Enter a valid 10-digit Russian phone number" },
  { iso2: "UA", name: "Ukraine", nativeName: "Україна", dialCode: "+380", nationalLength: 9, hint: "Enter a valid Ukrainian phone number" },
  { iso2: "ZA", name: "South Africa", dialCode: "+27", nationalLength: 9, hint: "Enter a valid South African mobile number" },
  { iso2: "NG", name: "Nigeria", dialCode: "+234", nationalLength: 10, hint: "Enter a valid Nigerian mobile number" },
  { iso2: "KE", name: "Kenya", dialCode: "+254", nationalLength: 9, hint: "Enter a valid Kenyan mobile number" },
  { iso2: "EG", name: "Egypt", nativeName: "مصر", dialCode: "+20", nationalLength: 10, hint: "Enter a valid Egyptian mobile number" },
  { iso2: "IL", name: "Israel", nativeName: "ישראל", dialCode: "+972", nationalLength: 9, hint: "Enter a valid Israeli mobile number" },
  { iso2: "BR", name: "Brazil", nativeName: "Brasil", dialCode: "+55", nationalLength: [10, 11], hint: "Enter a valid Brazilian phone number" },
  { iso2: "MX", name: "Mexico", nativeName: "México", dialCode: "+52", nationalLength: 10, hint: "Enter a valid Mexican phone number" },
  { iso2: "AR", name: "Argentina", dialCode: "+54", nationalLength: 10, hint: "Enter a valid Argentine phone number" },
  { iso2: "CO", name: "Colombia", dialCode: "+57", nationalLength: 10, hint: "Enter a valid Colombian mobile number" },
  { iso2: "CL", name: "Chile", dialCode: "+56", nationalLength: 9, hint: "Enter a valid Chilean mobile number" },
  { iso2: "PE", name: "Peru", nativeName: "Perú", dialCode: "+51", nationalLength: 9, hint: "Enter a valid Peruvian mobile number" },
  { iso2: "IS", name: "Iceland", nativeName: "Ísland", dialCode: "+354", nationalLength: 7, hint: "Enter a valid Icelandic phone number" },
  { iso2: "AF", name: "Afghanistan", nativeName: "افغانستان", dialCode: "+93", nationalLength: 9 },
  { iso2: "AL", name: "Albania", nativeName: "Shqipëria", dialCode: "+355", nationalLength: 9 },
  { iso2: "DZ", name: "Algeria", nativeName: "الجزائر", dialCode: "+213", nationalLength: 9 },
  { iso2: "AM", name: "Armenia", nativeName: "Հայաստան", dialCode: "+374", nationalLength: 8 },
  { iso2: "AZ", name: "Azerbaijan", nativeName: "Azərbaycan", dialCode: "+994", nationalLength: 9 },
  { iso2: "BH", name: "Bahrain", nativeName: "البحرين", dialCode: "+973", nationalLength: 8 },
  { iso2: "BY", name: "Belarus", nativeName: "Беларусь", dialCode: "+375", nationalLength: 9 },
  { iso2: "BO", name: "Bolivia", dialCode: "+591", nationalLength: 8 },
  { iso2: "BA", name: "Bosnia and Herzegovina", nativeName: "Bosna i Hercegovina", dialCode: "+387", nationalLength: 8 },
  { iso2: "BW", name: "Botswana", dialCode: "+267", nationalLength: 8 },
  { iso2: "BG", name: "Bulgaria", nativeName: "България", dialCode: "+359", nationalLength: 9 },
  { iso2: "KH", name: "Cambodia", nativeName: "កម្ពុជា", dialCode: "+855", nationalLength: [8, 9] },
  { iso2: "CM", name: "Cameroon", dialCode: "+237", nationalLength: 9 },
  { iso2: "CR", name: "Costa Rica", dialCode: "+506", nationalLength: 8 },
  { iso2: "HR", name: "Croatia", nativeName: "Hrvatska", dialCode: "+385", nationalLength: 9 },
  { iso2: "CU", name: "Cuba", dialCode: "+53", nationalLength: 8 },
  { iso2: "CY", name: "Cyprus", nativeName: "Κύπρος", dialCode: "+357", nationalLength: 8 },
  { iso2: "CZ", name: "Czechia", nativeName: "Česko", dialCode: "+420", nationalLength: 9 },
  { iso2: "DO", name: "Dominican Republic", nativeName: "República Dominicana", dialCode: "+1", nationalLength: 10 },
  { iso2: "EC", name: "Ecuador", dialCode: "+593", nationalLength: 9 },
  { iso2: "EE", name: "Estonia", nativeName: "Eesti", dialCode: "+372", nationalLength: [7, 8] },
  { iso2: "ET", name: "Ethiopia", dialCode: "+251", nationalLength: 9 },
  { iso2: "GH", name: "Ghana", dialCode: "+233", nationalLength: 9 },
  { iso2: "GT", name: "Guatemala", dialCode: "+502", nationalLength: 8 },
  { iso2: "HN", name: "Honduras", dialCode: "+504", nationalLength: 8 },
  { iso2: "HU", name: "Hungary", nativeName: "Magyarország", dialCode: "+36", nationalLength: 9 },
  { iso2: "IQ", name: "Iraq", nativeName: "العراق", dialCode: "+964", nationalLength: 10 },
  { iso2: "IR", name: "Iran", nativeName: "ایران", dialCode: "+98", nationalLength: 10 },
  { iso2: "JM", name: "Jamaica", dialCode: "+1", nationalLength: 10 },
  { iso2: "JO", name: "Jordan", nativeName: "الأردن", dialCode: "+962", nationalLength: 9 },
  { iso2: "KZ", name: "Kazakhstan", nativeName: "Қазақстан", dialCode: "+7", nationalLength: 10 },
  { iso2: "KW", name: "Kuwait", nativeName: "الكويت", dialCode: "+965", nationalLength: 8 },
  { iso2: "LV", name: "Latvia", nativeName: "Latvija", dialCode: "+371", nationalLength: 8 },
  { iso2: "LB", name: "Lebanon", nativeName: "لبنان", dialCode: "+961", nationalLength: [7, 8] },
  { iso2: "LT", name: "Lithuania", nativeName: "Lietuva", dialCode: "+370", nationalLength: 8 },
  { iso2: "LU", name: "Luxembourg", dialCode: "+352", nationalLength: 9 },
  { iso2: "MO", name: "Macau", nativeName: "澳門", dialCode: "+853", nationalLength: 8 },
  { iso2: "MK", name: "North Macedonia", nativeName: "Северна Македонија", dialCode: "+389", nationalLength: 8 },
  { iso2: "MG", name: "Madagascar", dialCode: "+261", nationalLength: 9 },
  { iso2: "MT", name: "Malta", dialCode: "+356", nationalLength: 8 },
  { iso2: "MU", name: "Mauritius", dialCode: "+230", nationalLength: 8 },
  { iso2: "MD", name: "Moldova", nativeName: "Moldova", dialCode: "+373", nationalLength: 8 },
  { iso2: "MN", name: "Mongolia", nativeName: "Монгол", dialCode: "+976", nationalLength: 8 },
  { iso2: "MA", name: "Morocco", nativeName: "المغرب", dialCode: "+212", nationalLength: 9 },
  { iso2: "MZ", name: "Mozambique", dialCode: "+258", nationalLength: 9 },
  { iso2: "MM", name: "Myanmar", nativeName: "မြန်မာ", dialCode: "+95", nationalLength: [8, 9, 10] },
  { iso2: "NA", name: "Namibia", dialCode: "+264", nationalLength: 9 },
  { iso2: "NI", name: "Nicaragua", dialCode: "+505", nationalLength: 8 },
  { iso2: "OM", name: "Oman", nativeName: "عُمان", dialCode: "+968", nationalLength: 8 },
  { iso2: "PA", name: "Panama", nativeName: "Panamá", dialCode: "+507", nationalLength: 8 },
  { iso2: "PY", name: "Paraguay", dialCode: "+595", nationalLength: 9 },
  { iso2: "QA", name: "Qatar", nativeName: "قطر", dialCode: "+974", nationalLength: 8 },
  { iso2: "RO", name: "Romania", nativeName: "România", dialCode: "+40", nationalLength: 9 },
  { iso2: "RW", name: "Rwanda", dialCode: "+250", nationalLength: 9 },
  { iso2: "RS", name: "Serbia", nativeName: "Србија", dialCode: "+381", nationalLength: [8, 9] },
  { iso2: "SK", name: "Slovakia", nativeName: "Slovensko", dialCode: "+421", nationalLength: 9 },
  { iso2: "SI", name: "Slovenia", nativeName: "Slovenija", dialCode: "+386", nationalLength: 8 },
  { iso2: "SO", name: "Somalia", nativeName: "Soomaaliya", dialCode: "+252", nationalLength: [8, 9] },
  { iso2: "SD", name: "Sudan", nativeName: "السودان", dialCode: "+249", nationalLength: 9 },
  { iso2: "SY", name: "Syria", nativeName: "سوريا", dialCode: "+963", nationalLength: 9 },
  { iso2: "TZ", name: "Tanzania", dialCode: "+255", nationalLength: 9 },
  { iso2: "TN", name: "Tunisia", nativeName: "تونس", dialCode: "+216", nationalLength: 8 },
  { iso2: "UG", name: "Uganda", dialCode: "+256", nationalLength: 9 },
  { iso2: "UY", name: "Uruguay", dialCode: "+598", nationalLength: 8 },
  { iso2: "UZ", name: "Uzbekistan", nativeName: "Oʻzbekiston", dialCode: "+998", nationalLength: 9 },
  { iso2: "VE", name: "Venezuela", dialCode: "+58", nationalLength: 10 },
  { iso2: "YE", name: "Yemen", nativeName: "اليمن", dialCode: "+967", nationalLength: 9 },
  { iso2: "ZM", name: "Zambia", dialCode: "+260", nationalLength: 9 },
  { iso2: "ZW", name: "Zimbabwe", dialCode: "+263", nationalLength: 9 },
];

const countryByIso = new Map(PHONE_COUNTRIES.map((c) => [c.iso2.toUpperCase(), c]));

export function getPhoneCountry(iso2: string): PhoneCountry {
  return countryByIso.get(iso2.toUpperCase()) ?? countryByIso.get(DEFAULT_PHONE_COUNTRY_ISO)!;
}

export function getPhoneCountryHint(iso2: string): string | undefined {
  return getPhoneCountry(iso2).hint;
}

function lengthBounds(country: PhoneCountry): [number, number] {
  const len = country.nationalLength ?? [4, 15];
  if (typeof len === "number") return [len, len];
  return len;
}

export function validateNationalPhoneNumber(
  iso2: string,
  nationalNumber: string,
): { valid: boolean; message?: string } {
  const country = getPhoneCountry(iso2);
  const digits = nationalNumber.replace(/\D/g, "");

  if (!digits) {
    return { valid: false, message: "Phone number is required." };
  }

  if (country.pattern && !country.pattern.test(digits)) {
    return {
      valid: false,
      message: country.hint ?? "Enter a valid phone number for the selected country.",
    };
  }

  const [min, max] = lengthBounds(country);
  if (digits.length < min || digits.length > max) {
    return {
      valid: false,
      message:
        country.hint ??
        (min === max
          ? `Enter a valid ${min}-digit phone number.`
          : `Enter a valid phone number (${min}-${max} digits).`),
    };
  }

  return { valid: true };
}

/** Parse stored value into country + national digits (best effort). */
export function parseStoredPhone(
  stored: string,
  defaultIso = DEFAULT_PHONE_COUNTRY_ISO,
): { countryIso: string; nationalNumber: string } {
  const trimmed = stored.trim();
  if (!trimmed) {
    return { countryIso: defaultIso, nationalNumber: "" };
  }

  const digits = trimmed.replace(/\D/g, "");
  if (!digits) {
    return { countryIso: defaultIso, nationalNumber: "" };
  }

  const byDialLength = [...PHONE_COUNTRIES].sort(
    (a, b) => b.dialCode.replace(/\D/g, "").length - a.dialCode.replace(/\D/g, "").length,
  );

  for (const country of byDialLength) {
    const codeDigits = country.dialCode.replace(/\D/g, "");
    if (digits.startsWith(codeDigits) && digits.length > codeDigits.length) {
      return {
        countryIso: country.iso2,
        nationalNumber: digits.slice(codeDigits.length),
      };
    }
  }

  return { countryIso: defaultIso, nationalNumber: digits };
}

/** Format for API/storage: India keeps 10-digit national; others use country code + national. */
export function formatPhoneForStorage(iso2: string, nationalNumber: string): string {
  const digits = nationalNumber.replace(/\D/g, "");
  if (!digits) return "";

  if (iso2.toUpperCase() === DEFAULT_PHONE_COUNTRY_ISO) {
    return digits;
  }

  const codeDigits = getPhoneCountry(iso2).dialCode.replace(/\D/g, "");
  return `${codeDigits}${digits}`;
}

export function formatPhoneE164(iso2: string, nationalNumber: string): string {
  const digits = nationalNumber.replace(/\D/g, "");
  if (!digits) return "";
  const codeDigits = getPhoneCountry(iso2).dialCode.replace(/\D/g, "");
  return `+${codeDigits}${digits}`;
}
