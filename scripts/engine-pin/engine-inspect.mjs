const NAMESPACE_PROPERTY = /(try\{[\w$]+\[([\w$]+)\]=[\w$]+\([\w$]+,([\w$]+),[\w$]+,([\w$]+)\[\2\],0)(\)\}catch\([\w$]+\)\{[\w$]+\([\w$]+\([\w$]+\)&&"ReferenceError"===)/g;

export const namespaceValues = (text) => {
  const found = [...text.matchAll(NAMESPACE_PROPERTY)].length;
  if (found !== 1) throw new Error(`node-inspect-extracted: expected 1 module namespace property, found ${found}; review the namespace patch before vendoring this version`);
  return text.replace(NAMESPACE_PROPERTY, (_, before, at, space, keys, after) => `${before},{value:${space}[${keys}[${at}]],configurable:!0,enumerable:!0}${after}`);
};
