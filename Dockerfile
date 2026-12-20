FROM node:20-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY . .
# Hugging Face Spaces memakai port 7860; layanan lain biasanya mengisi PORT sendiri
ENV PORT=7860
EXPOSE 7860
CMD ["node", "server.js"]
