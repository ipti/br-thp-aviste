import { Module } from '@nestjs/common';
import { MigrationModule } from '../migration/migration.module';
import { TermsCache } from './terms-cache.service';
import { TermsClient } from './terms-client.service';
import { TermsController } from './terms.controller';
import { TermsService } from './terms.service';
@Module({ imports: [MigrationModule], controllers: [TermsController], providers: [TermsCache, TermsClient, TermsService] })
export class TermsModule {}
