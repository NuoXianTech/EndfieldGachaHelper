import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { createApplication, createOpenApi } from './application';

async function exportDocument() {
  const app = await createApplication();
  try {
    await writeFile('openapi.json', JSON.stringify(createOpenApi(app), null, 2) + '\n');
  } finally {
    await app.close();
  }
}
void exportDocument();
