export const christmasEnd = Date.parse("2027-01-02T00:00:00+08:00");
export const christmasMorning = Date.parse("2026-12-25T00:00:00+08:00");
export function deliveryOpen(time: number) {
  return time >= christmasMorning && time < christmasEnd;
}
export function christmasSeason(time: number) {
  return time >= Date.parse("2026-12-19T00:00:00+08:00") && time < christmasEnd;
}

export type Wish = {
  id: string;
  content: string;
  hearts: number;
  liked: boolean;
  approved?: boolean | null;
};

// Only the signed-in author's receipt carries moderation state.
export function treeWishes(
  current: Wish[],
  feed: Wish[],
  receipt: Wish | null,
) {
  const local = current.filter((w) => w.id.startsWith("local-"));
  if (!receipt || receipt.approved === false) return [...local, ...feed];
  const published = feed.find((w) => w.id === receipt.id);
  return [
    published ?? receipt,
    ...local,
    ...feed.filter((w) => w.id !== receipt.id),
  ];
}
export function wishLabel(entry: Wish) {
  if (entry.approved === null) return "Your wish · Pending review";
  if (entry.id.startsWith("local-")) return "On this device";
  return "";
}
export const houseWishes: Wish[] = [
  "May there always be a light on for you, wherever you call home.",
  "愿今年冬天，有人陪你等初雪，也有人记得给你留一盏灯。",
  "Here’s to a table with room for one more, and a night that lasts a little longer.",
  "愿你新的一年，有勇气试错，也有重新开始的好运气。",
  "May a song on the radio take you back to your happiest Christmas.",
].map((content, i) => ({ id: "house-" + i, content, hearts: 0, liked: false }));

export const localWishKey = "econmind.christmas.2026.wish";
export function localWishes(storage: Storage, now: number): Wish[] {
  if (!christmasSeason(now)) {
    storage.removeItem(localWishKey);
    return [];
  }
  const raw = storage.getItem(localWishKey);
  if (!raw) return [];
  // Earlier local previews saved a single plain-text wish.
  let entries: { id: string; content: string }[] = [
    { id: "local-0", content: raw },
  ];
  if (raw.startsWith('{"entries":')) {
    try {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed.entries)) entries = parsed.entries;
    } catch {
      /* A plain-text wish may itself begin with JSON punctuation. */
    }
  }
  return entries
    .filter(
      (w) =>
        typeof w?.content === "string" &&
        typeof w.id === "string" &&
        w.id.startsWith("local-"),
    )
    .slice(0, 30)
    .map((w) => ({
      id: w.id,
      content: w.content.slice(0, 120),
      liked: false,
      hearts: 0,
    }));
}
export function storeLocalWishes(storage: Storage, rows: Wish[]) {
  const entries = rows
    .filter((w) => w.id.startsWith("local-"))
    .map(({ id, content }) => ({ id, content }));
  if (entries.length)
    storage.setItem(localWishKey, JSON.stringify({ entries }));
  else storage.removeItem(localWishKey);
}
export function readWish(storage: Storage, now: number) {
  return localWishes(storage, now)[0]?.content ?? null;
}

// Prefer community and device wishes. House cards keep all three gifts playable offline.
export function drawWish(
  wishes: Wish[],
  drawn: Set<string>,
  random = Math.random(),
) {
  const available = (w: Wish) => !drawn.has(w.id);
  const community = wishes.filter(available);
  let pool = community.length ? community : houseWishes.filter(available);
  if (!pool.length) {
    drawn.clear();
    pool = wishes.length ? wishes : houseWishes;
  }
  return pool[Math.floor(random * pool.length)];
}
