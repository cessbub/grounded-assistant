/** Posts JSON and throws an error with a message that's ready to show on screen. */
export async function postJson<T>(url: string, body: unknown): Promise<T> {
  const response = await fetch(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => {
    throw new Error("The app isn't responding. Check that npm run dev is still running.");
  });
  const data = await response.json().catch(() => null);
  if (!response.ok || !data) throw new Error(data?.error ?? "The app sent back an unreadable response. Try again.");
  return data as T;
}
