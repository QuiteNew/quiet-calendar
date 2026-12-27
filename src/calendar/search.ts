/** Whether one of `texts` has `query` in it. An empty one is in all. */
export function matches(query: string, ...texts: (string | undefined)[]) {
  const q = query.trim().toLowerCase()
  return !q || texts.some((t) => t?.toLowerCase().includes(q))
}
