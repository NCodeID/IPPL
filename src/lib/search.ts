/** Cocokkan kata kunci pencarian dengan salah satu nilai (tanpa membedakan huruf besar/kecil). */
export function matchesSearch(keyword: string, ...values: (string | number | null | undefined)[]) {
  const needle = keyword.trim().toLowerCase()
  return (
    !needle ||
    values.some((value) =>
      String(value ?? '')
        .toLowerCase()
        .includes(needle),
    )
  )
}
