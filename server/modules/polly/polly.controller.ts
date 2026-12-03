import { Controller, Get, Param, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { PollyMediaService } from './polly-media.service';
import { POLLY_PAGE } from './polly.page';

@Controller()
export class PollyController {
  constructor(private readonly media: PollyMediaService) {}

  @Get(['/', '/index.html'])
  page(@Req() request: Request, @Res() response: Response): void {
    if (!request.path.endsWith('/') && !request.path.endsWith('/index.html')) {
      response.redirect(308, request.path + '/'); return;
    }
    const base: string = (process.env.CLIENT_BASE_PATH ?? '').replace(/\/+$/, '') + '/';
    response.setHeader('Cache-Control', 'no-cache');
    response.setHeader('Content-Security-Policy', "frame-ancestors 'none'");
    response.type('html').send(POLLY_PAGE.replace('<head>', '<head><base href="' + base + '">'));
  }

  @Get(['/assets/*', '/icon-192.png', '/icon-512.png'])
  async asset(@Param('0') asset: string | undefined, @Req() request: Request, @Res() response: Response): Promise<void> {
    const name: string = asset ? 'assets/' + asset : request.path.split('/').pop() ?? '';
    const data: Buffer = await this.media.get(name);
    response.type(name.endsWith('.mp3') ? 'audio/mpeg' : name.endsWith('.webp') ? 'image/webp' : 'image/png');
    response.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
    response.setHeader('Accept-Ranges', 'bytes');
    const range: string | undefined = request.headers.range;
    if (range) {
      const match: RegExpExecArray | null = /^bytes=(\d*)-(\d*)$/.exec(range);
      let start: number = match?.[1] ? Number(match[1]) : 0;
      let end: number = match?.[2] ? Number(match[2]) : data.length - 1;
      if (match && !match[1] && match[2]) { start = Math.max(0, data.length - end); end = data.length - 1; }
      end = Math.min(end, data.length - 1);
      if (!match || start > end || start >= data.length || !Number.isSafeInteger(start) || !Number.isSafeInteger(end)) {
        response.status(416).setHeader('Content-Range', 'bytes */' + data.length);
        response.end(); return;
      }
      response.status(206).setHeader('Content-Range', `bytes ${start}-${end}/${data.length}`);
      response.setHeader('Content-Length', end - start + 1);
      response.send(data.subarray(start, end + 1)); return;
    }
    response.setHeader('Content-Length', data.length);
    response.send(data);
  }
}
