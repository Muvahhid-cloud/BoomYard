export const ACCOUNT_COOKIE = 'boomyard-account';

/** The name of the signed-in player, for showing only. The server never trusts it. */
export function accountName(): string {
  const found = document.cookie.split('; ').find((c) => c.startsWith(`${ACCOUNT_COOKIE}=`));
  try {
    return decodeURIComponent(found?.slice(ACCOUNT_COOKIE.length + 1) ?? '');
  } catch {
    return '';
  }
}
