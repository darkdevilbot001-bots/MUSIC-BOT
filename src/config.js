import "dotenv/config";

const required = ["DISCORD_TOKEN", "DISCORD_CLIENT_ID"];
export function validateConfig() {
  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(", ")}`);
  }
}

export const config = {
  token: process.env.DISCORD_TOKEN,
  clientId: process.env.DISCORD_CLIENT_ID,
  guildId: process.env.DISCORD_GUILD_ID || null,
  youtubeCookies: process.env.YOUTUBE_COOKIES || null,
  youtubeCookiesB64: process.env.YOUTUBE_COOKIES_B64 || null
};
