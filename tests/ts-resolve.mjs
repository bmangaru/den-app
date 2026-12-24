// Lets the Node test runner load the app's .ts files, whose imports leave out ".ts" (as Metro expects).
import { register } from 'node:module';

register(
  'data:text/javascript,' +
    encodeURIComponent(`
export async function resolve(specifier, context, next) {
  try {
    return await next(specifier, context);
  } catch (e) {
    if (specifier.startsWith('.') && !/\\.[a-z]+$/.test(specifier)) return next(specifier + '.ts', context);
    throw e;
  }
}`),
  import.meta.url,
);
