// Extend the visible suffix only when two device UIDs would look identical.
export function shortUid(uid: string, peers: readonly string[]): string {
  let length = 6;
  while (length < uid.length && peers.some((id) => id !== uid && id.endsWith(uid.slice(-length)))) {
    length += 2;
  }
  return uid.slice(-length).toUpperCase();
}
