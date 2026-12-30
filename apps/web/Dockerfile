# Dockerfile só do front (alternativa ao deploy de um serviço só da
# raiz): vite preview servindo o build e fazendo proxy de /api para
# API_URL, o que mantém o cookie httpOnly same-origin.
FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci
COPY . .
RUN npm run build
EXPOSE 5173
# PORT é injetado pela plataforma (Render/Railway); sem ele, 5173.
CMD ["sh", "-c", "npm run preview -- --host 0.0.0.0 --port ${PORT:-5173}"]
