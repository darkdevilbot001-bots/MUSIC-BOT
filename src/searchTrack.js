export async function resolveSearchTrack(query, youtubeCookiesConfigured, resolveYouTube, resolveSoundCloud) {
  if (youtubeCookiesConfigured) {
    try {
      return await resolveYouTube(`ytsearch1:${query}`);
    } catch (error) {
      console.warn("YouTube search missed; trying SoundCloud:", error.message);
    }
  }
  return resolveSoundCloud(query);
}
