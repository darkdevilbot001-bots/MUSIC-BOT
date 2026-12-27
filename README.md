# Internet Archive Discord Music Bot

A music-only Discord bot that searches and streams licensed audio from the Internet Archive. It does not use YouTube, cookies, yt-dlp, or a provider API key.

## Requirements and setup

- Node.js 20 or newer
- A Discord application and bot

1. Invite the bot with the `bot` and `applications.commands` scopes.
2. Grant View Channel, Send Messages, Connect, and Speak permissions.
3. Copy `.env.example` to `.env` and set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`.
4. Run `npm install`, then `npm start`.

Slash commands sync to the bot's current servers at startup. `npm run deploy` can also register them; set `DISCORD_GUILD_ID` for immediate test-server deployment.

## Render

Set `DISCORD_TOKEN` and `DISCORD_CLIENT_ID`. No cookies, provider API key, or yt-dlp setup is required. Render supplies `PORT` for the health check.

## Music source and commands

`/play query:<song or artist>` searches Internet Archive audio. The bot only selects items whose metadata declares CC BY, CC BY-SA, or a public-domain license and that contain a playable audio file. The catalog is varied and will not include every commercial song.

- `/join`, `/leave`
- `/pause`, `/resume`, `/skip`, `/stop`
- `/volume`, `/loop`, `/queue`, `/nowplaying`
- `/shuffle`, `/autoplay`

The Internet Archive catalog and item metadata determine availability. Use only audio you are authorized to play.
