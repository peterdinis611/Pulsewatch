import Fuse, { type IFuseOptions } from "fuse.js";

const fuseOptions = {
  threshold: 0.38,
  ignoreLocation: true,
  includeScore: true,
  minMatchCharLength: 1,
} as const;

export function fuzzySearch<T>(
  items: readonly T[],
  query: string,
  keys: NonNullable<IFuseOptions<T>["keys"]>,
  limit: number,
): T[] {
  const needle = query.trim();
  if (!needle) {
    return items.slice(0, limit);
  }
  const fuse = new Fuse([...items], { ...fuseOptions, keys });
  return fuse.search(needle, { limit }).map((hit) => hit.item);
}
