import { MigrationSyncService } from './migration-sync.service';
import { Module } from '@nestjs/common';
import { MigrationService } from './migration.service';
import { MigrationController } from './migration.controller';

@Module({
  exports: [MigrationService],
  controllers: [MigrationController],
  providers: [MigrationService, MigrationSyncService],
})
export class MigrationModule {}
