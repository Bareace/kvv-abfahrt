import { createApp } from './src/app.js';

const port = Number(process.env.PORT) || 3000;
const app = createApp({
  ...(process.env.EFA_DM_URL && { dmUrl: process.env.EFA_DM_URL }),
  ...(process.env.EFA_STOPFINDER_URL && { stopFinderUrl: process.env.EFA_STOPFINDER_URL }),
});

app.listen(port, () => {
  console.log(`KVV Abfahrt running on http://localhost:${port}`);
});
