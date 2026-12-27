// Optional: the bot also registers commands by itself when it starts.
require('dotenv').config();
const { REST, Routes } = require('discord.js');
const commands = require('./commands');

(async () => {
  const { DISCORD_TOKEN, CLIENT_ID } = process.env;
  if (!DISCORD_TOKEN || !CLIENT_ID) throw new Error('Set DISCORD_TOKEN and CLIENT_ID first.');
  const rest = new REST({ version: '10' }).setToken(DISCORD_TOKEN);
  await rest.put(Routes.applicationCommands(CLIENT_ID), { body: commands });
  console.log('Global slash commands deployed successfully.');
})().catch(err => {
  console.error(err);
  process.exit(1);
});
