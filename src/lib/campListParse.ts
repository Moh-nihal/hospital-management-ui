/** Parses camp rows from camp workflow `getdetails` / `search` responses. */
export function parseCampListFromWorkflowData(data: unknown): Record<string, unknown>[] {
  if (data == null) return [];

  const envelope: unknown = Array.isArray(data) ? data[0] : data;
  if (!envelope || typeof envelope !== 'object') return [];

  const record = envelope as Record<string, unknown>;
  const raw =
    record.camp ??
    record.Camp ??
    record.camps ??
    record.Camps;

  if (raw === undefined || raw === null || raw === '') {
    return [];
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim();
    if (!trimmed || trimmed === '[]') return [];
    try {
      const parsed: unknown = JSON.parse(trimmed);
      return Array.isArray(parsed) ? (parsed as Record<string, unknown>[]) : [];
    } catch {
      return [];
    }
  }

  if (Array.isArray(raw)) {
    return raw as Record<string, unknown>[];
  }

  if (isCampRow(record)) {
    return [record];
  }

  return [];
}

function isCampRow(item: Record<string, unknown>): boolean {
  return Boolean(
    item.CampCode ??
      item.campCode ??
      item.code ??
      item.CampName ??
      item.campName ??
      item.name ??
      item.Name ??
      item.Camp_GDID ??
      item.camp_gdid,
  );
}
