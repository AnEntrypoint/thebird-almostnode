const NAME = '[\\w$]+';
const pattern = (source, flags = 'g') => new RegExp(source.replaceAll('#', NAME), flags);

export const REPLACED = 'echo cat printf ls mkdir mktemp rmdir touch rm cp mv ln chmod readlink head tail wc stat grep fgrep egrep sed awk sort uniq comm cut paste tr rev nl fold expand unexpand strings split join tee find basename dirname du env history xargs base64 diff sleep seq md5sum sha1sum sha256sum gzip gunzip zcat curl jq which'.split(' ');

const LAZY = pattern('((#)=\\((#),(#),(#)\\)=>\\(\\)=>\\{if\\(\\5\\)throw \\5\\[0\\];try\\{return \\3&&\\(\\4=\\3\\(\\3=0\\)\\),\\4\\})', '');
const EXPORTS = pattern('(#)=\\((#),(#)\\)=>\\{for\\(var (#) in \\3\\)#\\(\\2,\\4,\\{get:\\3\\[\\4\\],enumerable:!0\\}\\)\\}', '');

export const withoutReplaced = (text) => {
  const [, , lazy] = LAZY.exec(text) ?? [];
  const [, exporter] = EXPORTS.exec(text) ?? [];
  if (!lazy || !exporter) throw new Error('just-bash: no lazy module helpers found; review the replaced commands before vendoring this version');
  let kept = text;
  for (const name of REPLACED) {
    const entry = new RegExp(`\\{name:"${name}",load:async\\(\\)=>\\(await Promise\\.resolve\\(\\)\\.then\\(\\(\\)=>\\((${NAME})\\(\\),(${NAME})\\)\\)\\)\\.${NAME}\\},?`, 'g');
    const found = [...kept.matchAll(entry)];
    if (found.length !== 1) throw new Error(`just-bash: expected 1 command named ${name}, found ${found.length}; review the replaced commands before vendoring this version`);
    kept = kept.replace(entry, '');
    const [, , exported] = found[0];
    const quoted = exported.replaceAll('$', '\\$');
    if (!new RegExp(`\\(\\),${quoted}\\)\\)`).test(kept)) kept = kept.replace(new RegExp(`(?<![\\w$])${exporter.replaceAll('$', '\\$')}\\(${quoted},\\{[^{}]*\\}\\);`), '');
  }
  return kept.replaceAll(new RegExp(`(?<=[,\\s]${NAME}=)${lazy.replaceAll('$', '\\$')}\\(\\(\\)=>\\{`, 'g'), `/* @__PURE__ */${lazy}(()=>{`);
};
