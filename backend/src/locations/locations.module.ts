import { Module } from '@nestjs/common';
import { CepService } from './cep.service';
import { LocationsController } from './locations.controller';

@Module({
  controllers: [LocationsController],
  providers: [CepService],
})
export class LocationsModule {}
