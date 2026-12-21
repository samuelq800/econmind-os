import type { Wish } from "./christmas";
import { getSupabaseBrowserClient } from "./supabase/client";

export type OwnPost = Wish & { wide?: boolean };
export function isPost(value: unknown): value is OwnPost {
  const item = value as OwnPost;
  return (
    !!item &&
    typeof item.id === "string" &&
    item.id.length > 0 &&
    !item.id.startsWith("house-") &&
    !item.id.startsWith("local-") &&
    typeof item.content === "string" &&
    !!item.content.trim() &&
    [...item.content].length <= 120 &&
    typeof item.liked === "boolean" &&
    Number.isSafeInteger(item.hearts) &&
    item.hearts >= 0
  );
}

export async function memberBoard(
  beta: boolean,
  signal: AbortSignal,
  postReady = true,
): Promise<{ entries: Wish[]; mine: OwnPost | null; removed?: boolean }> {
  const client = getSupabaseBrowserClient();
  if (!client) throw new Error("Unavailable");
  const result = postReady
    ? await client
        .rpc("member_christmas_board_2026", { p_include_beta: beta })
        .abortSignal(signal)
    : { data: null, error: { code: "PGRST202" } };
  let board = result.data;
  if (beta && result.error?.code === "PGRST202" && !signal.aborted) {
    // Preserve the original readers during a rolling upgrade. New submissions
    // always require the RPC for the audience named on the submit button.
    const [feed, receipt] = await Promise.all([
      client.rpc("get_christmas_wishes").abortSignal(signal),
      client.rpc("get_my_christmas_wish").abortSignal(signal),
    ]);
    if (feed.error || receipt.error) throw new Error("Board unavailable");
    board = {
      entries: feed.data,
      mine: receipt.data?.approved === true ? receipt.data : null,
    };
  } else if (result.error) throw result.error;
  if (
    !Array.isArray(board?.entries) ||
    !board.entries.every(isPost) ||
    (board.mine !== null &&
      (!isPost(board.mine) || board.mine.approved !== true))
  )
    throw new Error("Board unavailable");
  return board;
}
