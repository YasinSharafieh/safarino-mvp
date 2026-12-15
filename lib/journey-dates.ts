import { addDaysToIso } from "./jalali";

/** Moving the outbound shifts the return by the same number of days. */
export function moveJourneyDate(current: { departureDate: string; returnDate: string; days: number }, leg: "outbound" | "return", date: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(`${date}T00:00:00Z`)) || new Date(`${date}T00:00:00Z`).toISOString().slice(0, 10) !== date) return null;
  if (leg === "return") {
    if (!current.departureDate || date <= current.departureDate) return null;
    const nights = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${current.departureDate}T00:00:00Z`)) / 86_400_000);
    return { departureDate: current.departureDate, returnDate: date, days: nights };
  }
  const oldDeparture = current.departureDate;
  const delta = oldDeparture ? Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${oldDeparture}T00:00:00Z`)) / 86_400_000) : 0;
  const returnDate = current.returnDate && oldDeparture ? addDaysToIso(current.returnDate, delta) : current.returnDate;
  if (returnDate && returnDate <= date) return null;
  const days = returnDate ? Math.round((Date.parse(`${returnDate}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000) : current.days;
  return { departureDate: date, returnDate, days };
}
