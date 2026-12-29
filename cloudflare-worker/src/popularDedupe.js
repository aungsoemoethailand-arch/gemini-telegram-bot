// Pure helpers for de-duplicating the 🔥 popular-search list.
//
// The same book/author can be recorded under several search_keys: older
// rows kept Myanmar tone marks (မြသန်းတင့်) while newer rows strip them
// (မြသန်တင်), and title-only vs title+author queries resolve to the same
// catalog book. Listing those rows separately showed the same book twice
// (owner screenshot 2026-12-29: ခန်းဆောင်နီအိပ်မက် at #1 and #5).
// Merge at query time: group by resolved book id when a book was found,
// otherwise by the normalized query; distinct users are the UNION across
// variants (a user who searched both spellings counts once), total
// searches are summed, then re-rank.

export function mergePopularRows(rows, normalizeKey, limit = 10) {
  const groups = new Map();
  for (const row of rows || []) {
    const bookId = row?.book?.id ? Number(row.book.id) : null;
    const key = bookId ? `book:${bookId}` : `q:${normalizeKey(row?.query_text || row?.search_key || "")}`;
    let group = groups.get(key);
    if (!group) {
      group = {
        ...row,
        total_searches: 0,
        users: new Set(),
        last_searched_at: 0,
        variants: 0,
      };
      groups.set(key, group);
    }
    group.variants += 1;
    group.total_searches += Number(row.total_searches || 0);
    group.last_searched_at = Math.max(group.last_searched_at, Number(row.last_searched_at || 0));
    const ids = Array.isArray(row.user_ids)
      ? row.user_ids
      : String(row.user_ids || "").split(",").filter(Boolean);
    for (const id of ids) group.users.add(String(id));
    // Keep the representative row (query_text/book) of the strongest variant.
    if (Number(row.total_searches || 0) > Number(group.representative_total || 0)) {
      group.representative_total = Number(row.total_searches || 0);
      group.query_text = row.query_text;
      group.search_key = row.search_key;
      if (row.book) group.book = row.book;
    }
  }
  return [...groups.values()]
    .map((group) => ({
      ...group,
      unique_users: group.users.size || Number(group.unique_users || 0),
    }))
    .sort((a, b) =>
      b.total_searches - a.total_searches ||
      b.unique_users - a.unique_users ||
      b.last_searched_at - a.last_searched_at)
    .slice(0, limit);
}
