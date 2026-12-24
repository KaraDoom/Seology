import { netlifyApp } from '../../src/web/netlify.ts';

export default (req: Request, context: { ip: string }) => netlifyApp(req, context.ip);

export const config = { path: '/*', excludedPath: '/background/*' };
