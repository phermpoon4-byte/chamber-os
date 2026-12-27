import { serve } from './server.js';
const port = Number(process.env.TWIN_PORT ?? 8787);
const instance = await serve(port);
console.log('Chamber ready at ws://127.0.0.1:' + port + '/ws');
process.once('SIGINT', instance.close);
process.once('SIGTERM', instance.close);
