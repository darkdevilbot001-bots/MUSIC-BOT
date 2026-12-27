export function isValidNetscapeCookieFile(content) {
  const rows = content
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")));

  const validRows = rows.length > 0 && rows.every((row) => {
    const fields = row.split("\t");
    return fields.length === 7 &&
      fields[0].length > 0 &&
      /^(TRUE|FALSE)$/i.test(fields[1]) &&
      fields[2].startsWith("/") &&
      /^(TRUE|FALSE)$/i.test(fields[3]) &&
      /^\d+$/.test(fields[4]) &&
      fields[5].length > 0;
  });
  if (!validRows) return false;

  const now = Math.floor(Date.now() / 1000);
  return rows.some((row) => {
    const expires = Number(row.split("\t")[4]);
    return expires === 0 || expires > now;
  });
}
