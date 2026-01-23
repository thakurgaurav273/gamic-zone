import Redis from 'ioredis';
import dotenv from 'dotenv';
import path from 'path';

dotenv.config({ path: '../.env' });

const redisUrl = process.env.REDIS_URL || 'redis://localhost:6379';
console.log('Testing connection to:', redisUrl);

const redis = new Redis(redisUrl, {
    maxRetriesPerRequest: 1,
});

redis.on('connect', () => {
    console.log('✅ Connected to Redis!');
    process.exit(0);
});

redis.on('error', (err) => {
    console.error('❌ Redis Connection Error:', err.message);
    process.exit(1);
});

setTimeout(() => {
    console.error('❌ Connection timed out');
    process.exit(1);
}, 5000);
