import { REST, Routes } from "discord.js";
import { commands } from "./commands.js";
import { config, validateConfig } from "./config.js";

validateConfig();
const rest = new REST({ version: "10" }).setToken(config.token);

try {
  const route = config.guildId
    ? Routes.applicationGuildCommands(config.clientId, config.guildId)
    : Routes.applicationCommands(config.clientId);
  await rest.put(route, { body: commands });
  console.log(config.guildId ? "Guild commands deployed." : "Global commands deployed (may take up to an hour).");
  if (!config.guildId) {
    console.log("For immediate testing, set DISCORD_GUILD_ID in .env to a server ID and redeploy.");
  }
} catch (error) {
  console.error("Command deployment failed:", error);
  process.exitCode = 1;
}
