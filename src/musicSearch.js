async function searchMusic(query, searchYouTube, searchSoundCloud) {
  try {
    const results = await searchYouTube(query);
    if (results?.length) {
      return results
        .map((result) => ({
          title: result.title || 'YouTube Track',
          url: result.webpage_url || result.url || (result.id ? `https://www.youtube.com/watch?v=${result.id}` : null),
          duration: result.duration_string || result.durationRaw || 'Video',
          thumbnail: result.thumbnail || null,
        }))
        .filter((result) => result.url);
    }
  } catch (error) {
    console.log(`[search] YouTube search warning: ${error.message}`);
  }

  try {
    const results = await searchSoundCloud(query);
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
