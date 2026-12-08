# Render Deployment Guide

## Setup Instructions

1. **Create a new Web Service on Render:**
   - Go to [render.com](https://render.com)
   - Click "New +" → "Web Service"
   - Connect your GitHub repository
   - Select the repository

2. **Configure the Service:**
   - **Name:** `a3-house-backend`
   - **Environment:** `Node`
   - **Build Command:** `cd backend && npm install && npm run build`
   - **Start Command:** `cd backend && sh docker/entrypoint.sh node dist/server.js`
     (applies Prisma migrations, or pushes the schema if there are none yet, and seeds the admin user)
   - **Root Directory:** Leave empty (build command handles the directory change)

3. **Set Environment Variables in Render Dashboard:**
   ```
   NODE_ENV=production
   PORT=10000
   DATABASE_URL=your_postgres_connection_string   # e.g. a Render PostgreSQL instance
   SEED_ON_START=true
   SEED_SAMPLE_DATA=false
   ADMIN_PASSWORD=choose_a_strong_password
   REDIS_URL=your_redis_connection_string
   FRONTEND_URL=https://your-frontend-url.vercel.app
   JWT_SECRET=your_jwt_secret
   RAZORPAY_KEY_ID=your_razorpay_key_id
   RAZORPAY_KEY_SECRET=your_razorpay_key_secret
   BACKEND_URL=https://your-backend-url.onrender.com (will be set automatically by Render)
   ```

4. **Keep-Alive Service:**
   - The backend includes an automatic keep-alive service that pings itself every 5 minutes
   - This prevents the service from sleeping on Render's free tier
   - The keep-alive uses `RENDER_EXTERNAL_URL` environment variable (automatically set by Render)
   - You can also manually set `BACKEND_URL` if needed

5. **Alternative: External Keep-Alive Services (Backup):**
   - **UptimeRobot** (Free): https://uptimerobot.com
     - Create a monitor for: `https://your-backend-url.onrender.com/health`
     - Set interval to 5 minutes
   
   - **cron-job.org** (Free): https://cron-job.org
     - Create a cron job that pings: `https://your-backend-url.onrender.com/health`
     - Set to run every 5 minutes

## Important Notes

- **Free Tier Limitations:** Render's free tier spins down after 15 minutes of inactivity
- **Keep-Alive:** The built-in keep-alive service helps, but using an external service as backup is recommended
- **WebSocket Support:** Render supports WebSockets, so your Socket.io connections will work
- **Health Check:** The `/health` endpoint is used for keep-alive pings

## Troubleshooting

- If the service still sleeps, check that `RENDER_EXTERNAL_URL` is set correctly
- Verify the keep-alive logs in Render's service logs
- Consider upgrading to Render's paid plan ($7/month) for always-on service
