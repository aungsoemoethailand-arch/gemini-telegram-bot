// Search result totals (owner chose item 3, 2026-12-30): results were
// capped at 40, so an author/category with more matches showed a
// misleading "စုစုပေါင်း (40) အုပ်". Search already filters the whole
// catalog from the in-memory entry cache, so returning every match is
// cheap; pagination (5/page) covers all of them. The only payload that
// grew with the cap was the search session, which stored full rows —
// it now stores book ids only and rehydrates from the catalog cache,
// so even a 716-book result set is a few KB of session JSON.

// Compact session form: { id } for catalog rows; a row without an id
// (should not happen for catalog rows) keeps its display fields.
export function sessionRowRefs(rows) {
  return (rows || []).map((row) => (row?.id != null
    ? { id: Number(row.id) }
    : {
      id: null,
      chat_id: row?.chat_id,
      author: row?.author,
      title: row?.title,
      category: row?.category || "",
      link: row?.link,
    }));
}

// True when stored rows are id-only refs that need catalog rehydration.
// Legacy sessions stored full rows (with a title field) and pass through.
export function sessionRowsNeedRehydrate(rows) {
  return Array.isArray(rows) && rows.some((row) => row && !("title" in row));
}

// byId: Map<number, catalogRow>. Deleted books drop out, so the total
// on later pages reflects books that still exist.
export function rehydrateSessionRows(refs, byId) {
  return (refs || [])
    .map((ref) => (ref && "title" in ref ? ref : byId.get(Number(ref?.id))))
    .filter(Boolean);
}

// Secretary results show only the first page with no pagination, so a
// larger total must say how many are actually shown.
export function searchTotalText(total, shown) {
  const count = Number(total) || 0;
  const visible = Number(shown) || 0;
  return count > visible
    ? `စာအုပ် ${count} အုပ် (${visible} အုပ် ပြထားပါတယ်)`
    : `စာအုပ် ${count} အုပ်`;
}
