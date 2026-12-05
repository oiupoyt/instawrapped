// The link people share to bring friends to this instance. It is the page
// address only: no stats, names or anything from the export.

/** This instance's address, without index.html or a hash. */
export function siteUrl(loc: Location = location): string {
  return `${loc.origin}${loc.pathname.replace(/index\.html$/, "")}`;
}

export const INVITE_TEXT =
  "I made my Instagram Wrapped with instawrapped. It runs in your browser, so your DMs never get uploaded. Try yours:";

/** Share targets that take a prefilled message. Each one only receives the text and the link. */
export function shareTargets(url: string, message: string = INVITE_TEXT): { name: string; href: string }[] {
  const text = encodeURIComponent(message);
  const u = encodeURIComponent(url);
  return [
    { name: "WhatsApp", href: `https://wa.me/?text=${text}%20${u}` },
    { name: "X", href: `https://x.com/intent/post?text=${text}&url=${u}` },
    { name: "Telegram", href: `https://t.me/share/url?url=${u}&text=${text}` },
    { name: "Email", href: `mailto:?subject=${encodeURIComponent("Your year on Instagram, wrapped")}&body=${text}%20${u}` },
  ];
}
