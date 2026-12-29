
import { ValidationPipe } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import {
  DocumentBuilder,
  SwaggerModule,
} from '@nestjs/swagger';

import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  // Validate incoming DTOs throughout the application.
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: false,
      },
    }),
  );

  // Describe the REST API and its demo authentication mechanism.
  const swaggerConfig = new DocumentBuilder()
    .setTitle('Groupe Poncelet — Acquisition Scoring API')
    .setDescription(
      'API for managing acquisition targets, scoring criteria, ' +
      'historical calculations and synthetic registry enrichment.',
    )
    .setVersion('1.0.0')
    .addApiKey(
      {
        type: 'apiKey',
        in: 'header',
        name: 'x-demo-user',
      },
      'demo-user',
    )
    .build();

  const swaggerDocument = SwaggerModule.createDocument(
    app,
    swaggerConfig,
  );

  SwaggerModule.setup(
    'api/docs',
    app,
    swaggerDocument,
  );

  await app.listen(process.env.PORT ?? 3000);
}

await bootstrap();
