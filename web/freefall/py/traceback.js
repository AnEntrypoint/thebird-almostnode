export const format_exception = (error) => [`${error?.stack ?? ''}\n`, `${String(error)}\n`];
export const format_exc = () => '';
export const print_exc = () => {};
