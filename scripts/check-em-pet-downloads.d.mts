export function resolveTag(
  tag: string,
  read?: (url: string, init: RequestInit) => Promise<Response>,
): Promise<string>;
export function eligible(tag: string, release: unknown): boolean;
