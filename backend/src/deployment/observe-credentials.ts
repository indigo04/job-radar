/** Validate opt-in credentials without installing hooks or contacting the collector. */
export function observeCredentials(env: NodeJS.ProcessEnv) {
  const appKey = env.OBSERVE_APP_KEY?.trim();
  const appSecret = env.OBSERVE_APP_SECRET?.trim();
  if (
    !appKey ||
    !appSecret ||
    appKey === 'YOUR_APP_KEY' ||
    appSecret === 'YOUR_APP_SECRET'
  ) {
    throw new Error('Observe requires OBSERVE_APP_KEY and OBSERVE_APP_SECRET');
  }

  return { appKey, appSecret };
}
