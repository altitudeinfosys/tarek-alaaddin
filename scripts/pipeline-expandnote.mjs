// Private child of pipeline_approval.py only. Use the installed local MCP
// package's public client exports. The MCP summary omits deleted_at.
import { pathToFileURL } from "node:url";

try {
  const [, , client, nonce, id] = process.argv;
  if (process.stdout.isTTY || !nonce) throw new Error();
  const { getAuthedClient, getNote, listTags, searchNotes } = await import(pathToFileURL(client));
  const { supabase, userId } = await getAuthedClient();
  let rows;
  if (id) {
    rows = [await getNote(supabase, userId, id)];
  } else {
    const tags = (await listTags(supabase, userId)).filter(t => t.name === "tarekalaaddin");
    if (tags.length !== 1) throw new Error();
    rows = await searchNotes(supabase, userId, {
      tagIds: [tags[0].id], view: "active", limit: 100,
    });
  }
  const notes = rows.map(row => {
    if (!row || row.user_id !== userId || !userId || row.deleted_at !== null ||
        !Number.isSafeInteger(row.sync_version) || row.is_locked !== false || row.is_archived !== false ||
        typeof row.content !== "string" || "preview" in row || row.content_omitted ||
        row.truncated || row.is_truncated ||
        ("content_length" in row && row.content_length !== row.content.length)) return null;
    const { id, updated_at, sync_version, title, content, is_locked, is_archived, deleted_at } = row;
    return { id, updated_at, sync_version, title, content, is_locked, is_archived, deleted_at,
      tags: row.tags.map(tag => tag.name) };
  }).filter(Boolean);
  process.stdout.write(JSON.stringify({ nonce, notes }));
} catch {
  process.exitCode = 1;
}
