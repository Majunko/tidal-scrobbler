/** Lowercase and strip diacritics so "Kölsch" matches "kolsch". */
export const foldForSearch = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();

/** Case- and accent-insensitive filter over an item's title. */
export const filterByTitle = <T extends { title: string }>(items: T[], query: string): T[] => {
  const needle = foldForSearch(query.trim());
  if (!needle) return items;
  return items.filter((item) => foldForSearch(item.title).includes(needle));
};
