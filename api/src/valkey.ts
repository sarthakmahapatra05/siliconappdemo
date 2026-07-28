import Redis from 'ioredis';
import 'dotenv/config';

export const valkey = new Redis(process.env.REDIS_URL || 'redis://localhost:6379');

valkey.on('error', (err) => {
  console.error('Valkey connection error:', err);
});
