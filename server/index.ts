import 'dotenv/config';
import './load-env.js';
import { createApp } from './app.js';

const PORT = Number(process.env.PORT || 3001);
const app = createApp();

app.listen(PORT, () => {
  console.log(`Supabase URL set: ${Boolean(process.env.SUPABASE_URL)}`);
  console.log(`Supabase secret key set: ${Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY)}`);
  console.log(`[RAGNAROK SERVER] Running on http://localhost:${PORT}`);
});
