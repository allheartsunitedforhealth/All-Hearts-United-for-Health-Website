import type { Express } from 'express';
import { createAppServer } from '../server.ts';

let appPromise: Promise<Express> | null = null;

function getApp(): Promise<Express> {
  if (!appPromise) {
    appPromise = createAppServer();
  }
  return appPromise;
}

export default async function handler(req: any, res: any): Promise<void> {
  const app = await getApp();
  app(req, res);
}
