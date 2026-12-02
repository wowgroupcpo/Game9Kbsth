import { BadRequestException } from '@nestjs/common';
import { GameCatalogController } from './game-catalog.controller.js';

describe('GameCatalogController', () => {
  const controller = new GameCatalogController();

  it('rejects malformed page values before accessing the database', async () => {
    await expect(controller.list(undefined, undefined, '0', '20'))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects page sizes above the maximum', async () => {
    await expect(controller.list(undefined, undefined, '1', '51'))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects unsafe subject filters', async () => {
    await expect(controller.list(undefined, 'math% OR true', '1', '20'))
      .rejects.toThrow(BadRequestException);
  });

  it('rejects repeated query parameters before database access', async () => {
    await expect(controller.list(['math', 'science'])).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, undefined, ['1', '2'] as unknown as string)).rejects.toThrow(BadRequestException);
  });

  it('rejects unsupported sort values', async () => {
    await expect(controller.list(undefined, undefined, undefined, undefined, 'random')).rejects.toThrow(BadRequestException);
    await expect(controller.list(undefined, undefined, undefined, undefined, ['newest', 'title_asc'] as unknown as string)).rejects.toThrow(BadRequestException);
  });

  it('rejects malformed game IDs without querying the database', async () => {
    await expect(controller.getById('not-a-uuid')).rejects.toThrow(BadRequestException);
  });
});
