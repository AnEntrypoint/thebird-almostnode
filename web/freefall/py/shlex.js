const UNSAFE = /[^\w@%+=:,./-]/;

export const quote = (s) => {
  if (!s) return "''";
  return UNSAFE.test(s) ? `'${s.replaceAll("'", `'"'"'`)}'` : s;
};
export const join = (split) => Array.from(split, quote).join(' ');
