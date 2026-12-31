export const uuid4 = () => {
  const text = crypto.randomUUID();
  return { hex: text.replaceAll('-', ''), __str__: () => text, __repr__: () => `UUID('${text}')` };
};
