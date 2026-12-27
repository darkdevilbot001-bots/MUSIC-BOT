export function isValidNetscapeCookieFile(content) {
  const rows = content
    .split(/\r?\n/)
    .filter((line) => line && (!line.startsWith("#") || line.startsWith("#HttpOnly_")));

  return rows.length > 0 && rows.every((row) => {
    const fields = row.split("\t");
    return fields.length === 7 &&
      fields[0].length > 0 &&
      /^(TRUE|FALSE)$/i.test(fields[1]) &&
      fields[2].startsWith("/") &&
      /^(TRUE|FALSE)$/i.test(fields[3]) &&
      /^\d+$/.test(fields[4]) &&
      fields[5].length > 0;
  });
}
