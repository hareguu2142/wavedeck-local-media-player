import Fastify from 'fastify';
import cors from '@fastify/cors';
import fastifyStatic from '@fastify/static';
import multipart from '@fastify/multipart';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { registerApiRoutes } from './routes/api.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT ?? 4000);
const HOST = process.env.HOST ?? '0.0.0.0';

const app = Fastify({ logger: false });

await app.register(cors, { origin: true });
await app.register(multipart, {
  limits: {
    fileSize: 5 * 1024 * 1024 * 1024, // 5 GB per file
    files: 100,
  },
});
await registerApiRoutes(app);

// Serve built React client when available (production / single-server mode)
const clientDist = path.resolve(__dirname, '../../client/dist');
if (fs.existsSync(clientDist)) {
  await app.register(fastifyStatic, {
    root: clientDist,
    prefix: '/',
  });
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) {
      return reply.code(404).send({ error: 'API 경로를 찾을 수 없습니다.' });
    }
    return reply.sendFile('index.html');
  });
}

function getLanAddresses(): string[] {
  const nets = os.networkInterfaces();
  const ips: string[] = [];
  for (const list of Object.values(nets)) {
    for (const net of list ?? []) {
      if (net.family === 'IPv4' && !net.internal) {
        ips.push(net.address);
      }
    }
  }
  return ips;
}

try {
  await app.listen({ port: PORT, host: HOST });
  console.log(`\n🎵 WaveDeck Local Media Server 실행 중`);
  console.log(`   로컬 접속: http://localhost:${PORT}`);
  for (const ip of getLanAddresses()) {
    console.log(`   네트워크 접속 (모바일/태블릿): http://${ip}:${PORT}`);
  }
  console.log('');
} catch (err) {
  console.error('서버 시작 실패:', err);
  process.exit(1);
}
