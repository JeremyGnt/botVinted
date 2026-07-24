

export function normalizeSearchText(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase("fr-FR")
    .replace(/['’\-]/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function normalizeCondition(value: string | undefined): string | undefined {
  const condition = normalizeSearchText(value ?? "");
  if (condition.includes("neuf avec etiquette")) return "new";
  if (condition.includes("neuf sans etiquette")) return "new_without_tags";
  if (condition.includes("tres bon etat")) return "very_good";
  if (condition.includes("bon etat")) return "good";
  if (condition.includes("satisfaisant")) return "satisfactory";
  return undefined;
}
