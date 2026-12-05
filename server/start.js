import express from 'express';
import { fileURLToPath } from 'node:url';
import { createApp } from './app.js';

const app = createApp();
app.use(express.static(fileURLToPath(new URL('../dist', import.meta.url))));
const server = app.listen(Number(process.env.PORT || 4173), () => {
  console.log('StudyOS at http://localhost:' + server.address().port);
});
