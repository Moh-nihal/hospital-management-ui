/** Shared column widths for settings list tables (`table-fixed` + `colgroup`). */
export const SETTINGS_LIST_TABLE_CLASS = 'w-full table-fixed border-collapse text-left';

type SettingsListTableColGroupProps = {
  /** Percentage widths that should total 100%, e.g. `['28%', '14%', '26%', '32%']`. */
  widths: readonly string[];
};

const SettingsListTableColGroup = ({ widths }: SettingsListTableColGroupProps) => (
  <colgroup>
    {widths.map((width, index) => (
      <col key={`${width}-${index}`} style={{ width }} />
    ))}
  </colgroup>
);

export default SettingsListTableColGroup;
