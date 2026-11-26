/** Split an array into slices of at most `size` elements. */
export const chunkArray = <T>(items: readonly T[], size: number): T[][] => {
  if (size <= 0) throw new Error('chunk size must be positive');
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};
