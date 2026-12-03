import { Injectable, NotFoundException } from '@nestjs/common';
import { FileService } from '@lark-apaas/fullstack-nestjs-core';
import { createHash } from 'node:crypto';
import { gunzipSync } from 'node:zlib';
import type { PollyMediaPack } from '@shared/api.interface';

import { POLLY_MEDIA_PACKS, POLLY_MEDIA_INDEX } from './polly-media.manifest';

/** Only approved, immutable app-owned archives can be downloaded. */
export function unpackMedia(compressed: Buffer, pack: PollyMediaPack): Map<string, Buffer> {
  if (createHash('sha256').update(compressed).digest('hex') !== pack.sha256) throw new Error('Media checksum mismatch');
  const tar: Buffer = gunzipSync(compressed, { maxOutputLength: 80 * 1024 * 1024 });
  const files: Map<string, Buffer> = new Map();
  for (let offset: number = 0; offset + 512 <= tar.length;) {
    const header: Buffer = tar.subarray(offset, offset + 512);
    const name: string = header.subarray(0, 100).toString('utf8').replace(/\0.*$/, '');
    if (!name) break;
    const size: number = parseInt(header.subarray(124, 136).toString('ascii').replace(/\0.*$/, '').trim(), 8);
    if (!Number.isSafeInteger(size) || size < 0 || offset + 512 + size > tar.length) throw new Error('Invalid media archive');
    if (header[156] !== 48 && header[156] !== 0) throw new Error('Media archive must contain regular files');
    if (name.startsWith('/') || name.split('/').includes('..') || !/\.(png|mp3|webp)$/.test(name)) throw new Error('Invalid media filename');
    files.set(name, tar.subarray(offset + 512, offset + 512 + size));
    offset += 512 + Math.ceil(size / 512) * 512;
  }
  if (files.size !== pack.count) throw new Error('Media archive is incomplete');
  return files;
}

@Injectable()
export class PollyMediaService {
  private readonly pending: Map<string, Promise<Map<string, Buffer>>> = new Map();

  constructor(private readonly fileService: FileService) {}

  async get(path: string): Promise<Buffer> {
    // Keep old clients' v4 URLs valid while the new app uses a fresh v5 audio cache.
    const filename: string = path.replace('assets/audio/fast-v4/', 'assets/audio/fast-v5/').replace(/ /g, '%20');
    const kind: string | undefined = POLLY_MEDIA_INDEX[filename];
    if (!kind) throw new NotFoundException();
    let job: Promise<Map<string, Buffer>> | undefined = this.pending.get(kind);
    if (!job) {
      job = this.load(POLLY_MEDIA_PACKS[kind]);
      this.pending.set(kind, job);
      void job.catch((): void => { this.pending.delete(kind); });
    }
    const files: Map<string, Buffer> = await job;
    // Express decodes URL escapes, whereas the legacy audio filenames contain literal %20.
    const file: Buffer | undefined = files.get(filename);
    if (!file) throw new NotFoundException();
    return file;
  }

  private async load(pack: PollyMediaPack): Promise<Map<string, Buffer>> {
    const result = await this.fileService.from('bucket_aadlapmceweru').download(pack.path);
    const compressed: Buffer = Buffer.from(await result.content.arrayBuffer());
    return unpackMedia(compressed, pack);
  }
}
