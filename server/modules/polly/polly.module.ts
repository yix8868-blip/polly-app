import { Module } from '@nestjs/common';
import { PollyController } from './polly.controller';
import { PollyMediaService } from './polly-media.service';

@Module({ controllers: [PollyController], providers: [PollyMediaService] })
export class PollyModule {}
