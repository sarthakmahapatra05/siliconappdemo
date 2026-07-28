import { Hono } from 'hono';

const systemRoutes = new Hono();

// App Version Check Endpoint
systemRoutes.get('/version', (c) => {
  return c.json({
    latest_version: "1.0.1",
    min_version: "1.0.0", 
    release_notes: "Bug fixes and performance improvements.",
    download_url: "https://play.google.com/store/apps/details?id=edu.silicon.induction"
  });
});

export default systemRoutes;
