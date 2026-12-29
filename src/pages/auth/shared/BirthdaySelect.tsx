import { useMemo, useState } from "react";
import Dropdown, { type DropdownOption } from "../../../components/Dropdown";

const MONTHS: DropdownOption[] = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
].map((name, index) => ({
  label: name,
  value: String(index + 1),
}));

const CURRENT_YEAR = new Date().getFullYear();
const YEARS: DropdownOption[] = Array.from({ length: 120 }, (_, i) => {
  const year = String(CURRENT_YEAR - i);
  return { label: year, value: year };
});

function getDaysInMonth(month: string, year: string): number {
  if (!month) return 31;
  const y = year ? Number(year) : 2024;
  return new Date(y, Number(month), 0).getDate();
}

export default function BirthdaySelect({
  invalid = false,
}: {
  invalid?: boolean;
}) {
  const [month, setMonth] = useState("");
  const [day, setDay] = useState("");
  const [year, setYear] = useState("");

  const maxDays = getDaysInMonth(month, year);

  const days = useMemo<DropdownOption[]>(
    () =>
      Array.from({ length: maxDays }, (_, i) => {
        const d = String(i + 1);
        return { label: d, value: d };
      }),
    [maxDays],
  );

  function handleMonthChange(nextMonth: string): void {
    setMonth(nextMonth);
    if (day && Number(day) > getDaysInMonth(nextMonth, year)) setDay("");
  }

  function handleYearChange(nextYear: string): void {
    setYear(nextYear);
    if (day && Number(day) > getDaysInMonth(month, nextYear)) setDay("");
  }

  return (
    <div style={{ display: "flex", gap: "8px" }}>
      <Dropdown
        id="birthday-month"
        invalid={invalid && !month}
        label="Birth month"
        onChange={handleMonthChange}
        options={MONTHS}
        placeholder="Month"
        value={month}
      />

      <Dropdown
        id="birthday-day"
        invalid={invalid && !day}
        label="Birth day"
        onChange={setDay}
        options={days}
        placeholder="Day"
        value={day}
      />

      <Dropdown
        id="birthday-year"
        invalid={invalid && !year}
        label="Birth year"
        onChange={handleYearChange}
        options={YEARS}
        placeholder="Year"
        value={year}
      />
    </div>
  );
}