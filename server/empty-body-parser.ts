const noop = () => (_req: unknown, _res: unknown, next: () => void) => next();

export const json = noop;
export const urlencoded = noop;
export const raw = noop;
export const text = noop;

export default { json, urlencoded, raw, text };