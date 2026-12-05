import { createServer } from 'vite';
import { createApp } from './app.js';

const vite = await createServer({ server: { middlewareMode: true }, appType: 'spa' });
const app = createApp();
app.use(vite.middlewares);
const server = app.listen(Number(process.env.PORT || 5173), '127.0.0.1', () => {
  console.log('StudyOS at http://127.0.0.1:' + server.address().port);
});
