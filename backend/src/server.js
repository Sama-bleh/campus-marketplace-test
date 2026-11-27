// LOCAL entry point: `npm run dev` -> http://localhost:3000 with all three services.
require('dotenv').config({ quiet: true }); // loads backend/.env into process.env (first line, before anything reads it)
const { loadConfig } = require('./config');
const { createApp } = require('./app');

const PORT = Number(process.env.PORT) || 3000;

loadConfig()
  .then(() => {
    const app = createApp();
    app.listen(PORT, () => {
      console.log(`Campus Marketplace API running on http://localhost:${PORT}`);
      console.log(`Try: http://localhost:${PORT}/api/health and http://localhost:${PORT}/api/health/db`);
    });
  })
  .catch((error) => {
    console.error(`Could not start: ${error.message}`);
    console.error('Did you copy backend/.env.example to backend/.env and fill it in?');
    process.exit(1);
  });
