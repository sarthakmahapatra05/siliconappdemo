FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 5173
# Run Vite dev server, host flag is required for Docker port mapping
CMD ["npm", "run", "dev", "--", "--host"]
