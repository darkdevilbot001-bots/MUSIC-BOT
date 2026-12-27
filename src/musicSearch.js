async function searchMusic(query, searchProvider) {
  try {
    const results = await searchProvider(query, { limit: 10, source: { youtube: 'video' } });
    if (results?.length) {
      return results
        .map((result) => ({
          title: result.title || 'YouTube Track',
          url: result.url,
          duration: result.durationRaw || 'Video',
        }))
        .filter((result) => result.url);
    }
  } catch (error) {
    console.log(`[search] YouTube search warning: ${error.message}`);
  }

  try {
    const results = await searchProvider(query, { limit: 10, source: { soundcloud: 'tracks' } });
    return (results || [])
      .map((result) => ({
        title: result.name || result.title || 'Audio Track',
        url: result.permalink || result.url,
        duration: result.durationInSec
          ? `${Math.floor(result.durationInSec / 60)}:${String(result.durationInSec % 60).padStart(2, '0')}`
          : 'Track',
      }))
      .filter((result) => result.url);
  } catch (error) {
    console.error(`[search] SoundCloud fallback search error: ${error.message}`);
    return [];
  }
}

module.exports = searchMusic;
