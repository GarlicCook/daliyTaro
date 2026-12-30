/** '2026-12-25' → '2026년 12월 25일' */
export function formatDate(dateKey: string): string {
  const [year, month, day] = dateKey.split('-').map(Number);
  return `${year}년 ${month}월 ${day}일`;
}
