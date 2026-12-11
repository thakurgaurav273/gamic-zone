# Joyrack marketing site: static build served by nginx
FROM node:20-slim AS build
WORKDIR /app
COPY package.json package-lock.json* ./
RUN npm install --no-audit --no-fund
COPY . .
ARG VITE_APP_URL=https://app-joyrack.rentrik.in
ARG VITE_CONTACT_EMAIL=hello@rentrik.in
ENV VITE_APP_URL=$VITE_APP_URL VITE_CONTACT_EMAIL=$VITE_CONTACT_EMAIL
RUN npm run build

FROM nginx:1.27-alpine
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
