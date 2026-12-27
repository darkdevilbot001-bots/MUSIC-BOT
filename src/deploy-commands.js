// Optional: the bot also registers commands by itself when it starts.
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('./commands');

(async () => {
  const { DISCORD_TOKEN, CLIENT_ID, GUILD_ID } = process.env;
  if (!DISCORD_TOKEN || !CLIENT_ID || !GUILD_ID) throw new Error('Set DISCORD_TOKEN, CLIENT_ID and GUILD_ID first.');
  const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationGuildCommands(CLIENT_ID, GUILD_ID), { body: commands });
  console.log('Slash commands deployed successfully.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
