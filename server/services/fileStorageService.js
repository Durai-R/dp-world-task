import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";
import { config } from "../config.js";

export async function storeUpload(buffer, extension) {
  await mkdir(config.privateUploadDir, { recursive: true, mode: 0o700 });
  const storageName = `${randomUUID()}.${extension}`;
  const filePath = path.join(config.privateUploadDir, storageName);
  await writeFile(filePath, buffer, { flag: "wx", mode: 0o600 });
  return { storageName, filePath };
}

export async function readStoredFile(storageName) {
  return readFile(path.join(config.privateUploadDir, storageName));
}

export async function deleteStoredFile(storageName) {
  try {
    await unlink(path.join(config.privateUploadDir, storageName));
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
}
