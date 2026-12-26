/** Where the community service lives. Both values are public. Without both, the site has no votes, accounts or comments. */
export function communityConfig(url: string | undefined, key: string | undefined) {
  const [address, publicKey] = [url?.trim().replace(/\/+$/, ''), key?.trim()];
  return address && publicKey ? { url: address, key: publicKey } : undefined;
}

export const community = communityConfig(import.meta.env.PUBLIC_COMMUNITY_URL, import.meta.env.PUBLIC_COMMUNITY_KEY);
