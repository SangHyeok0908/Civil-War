const normalize = (text: string) => text.replace(/\s+/g, "").toLowerCase();

/** Members whose name contains the query; names starting with it come first. */
export function matchMembers<T extends { displayName: string }>(
  members: T[],
  query: string,
): T[] {
  const wanted = normalize(query);
  if (!wanted) return members;
  const found = members.filter((m) =>
    normalize(m.displayName).includes(wanted),
  );
  const starts = (m: T) => normalize(m.displayName).startsWith(wanted);
  return [...found.filter(starts), ...found.filter((m) => !starts(m))];
}
