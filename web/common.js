export const object = (properties, required = []) => ({ type: 'object', properties, required, additionalProperties: false });

export const messageOf = (error) => error?.message ?? String(error);
