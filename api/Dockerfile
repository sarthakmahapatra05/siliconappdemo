FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm install
COPY . .
EXPOSE 3000
# Run the dev server using tsx via npm script
CMD ["npm", "run", "dev"]
