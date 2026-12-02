jest.mock('@nestjs/schedule', () => ({
  SchedulerRegistry: class SchedulerRegistry {},
}));

jest.mock('cron', () => ({
  CronJob: jest.fn().mockImplementation((cronTime: string) => ({
    cronTime,
    start: jest.fn(),
  })),
}));

jest.mock('uuid', () => ({
  v4: () => '00000000-0000-0000-0000-000000000000',
}));

import { InteractionCronService } from './interaction.cron';
import { IInteractionRepository } from './interactions.repository';
import { ISeedRatingRepository } from '../ratings/seed-ratings.repository';
import { InteractionProducer } from '@/infrastructure/messaging/producers/interaction.producer';
import { IRedisLockService } from '@/infrastructure/redis/redis-lock.service';
import type { IRedisService } from '@/infrastructure/redis/redis.service';
import { IStorageService } from '@/infrastructure/storage/storage.service';
import { InteractionType } from './entities/interaction.entity';
import type { SchedulerRegistry } from '@nestjs/schedule';
import type { ConfigService } from '@nestjs/config';

describe('InteractionCronService', () => {
  let service: InteractionCronService;
  let repo: Record<string, jest.Mock>;
  let seedRepo: Record<string, jest.Mock>;
  let producer: { publishTrainingRequest: jest.Mock };
  let lockService: { runWithLock: jest.Mock };
  let redis: { hgetall: jest.Mock; hset: jest.Mock };
  let storage: { uploadBuffer: jest.Mock };
  let schedulerRegistry: {
    addCronJob: jest.Mock;
    doesExist: jest.Mock;
    deleteCronJob: jest.Mock;
  };
  let config: { get: jest.Mock };
  let loggerError: jest.SpyInstance;

  const interaction = {
    id: 10,
    type: InteractionType.LIKE,
    score: 1,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    user: { id: 'u1' },
    movie: { id: 2 },
  };

  beforeEach(() => {
    repo = { findLatestByCreatedAtAndId: jest.fn() };
    seedRepo = { findBatch: jest.fn() };
    producer = { publishTrainingRequest: jest.fn() };
    lockService = {
      runWithLock: jest.fn(
        async (
          _key: string,
          _ttl: number,
          callback: () => Promise<void>,
        ): Promise<void> => callback(),
      ),
    };
    redis = {
      hgetall: jest.fn().mockResolvedValue({}),
      hset: jest.fn(),
    };
    storage = {
      uploadBuffer: jest
        .fn()
        .mockResolvedValue('https://cdn.example.com/batch.jsonl'),
    };
    schedulerRegistry = {
      addCronJob: jest.fn(),
      doesExist: jest.fn().mockReturnValue(false),
      deleteCronJob: jest.fn(),
    };
    config = { get: jest.fn().mockReturnValue(undefined) };

    service = new InteractionCronService(
      repo as unknown as IInteractionRepository,
      seedRepo as unknown as ISeedRatingRepository,
      producer as unknown as InteractionProducer,
      lockService as unknown as IRedisLockService,
      redis as unknown as IRedisService,
      storage as unknown as IStorageService,
      schedulerRegistry as unknown as SchedulerRegistry,
      config as unknown as ConfigService,
    );

    jest.spyOn(service['logger'], 'log').mockImplementation(() => undefined);
    loggerError = jest
      .spyOn(service['logger'], 'error')
      .mockImplementation(() => undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('gửi batch mới, lưu checkpoint và publish training request', async () => {
    redis.hgetall.mockResolvedValue({
      lastCreatedAt: '2025-12-31T00:00:00.000Z',
      lastId: '9',
    });
    repo.findLatestByCreatedAtAndId
      .mockResolvedValueOnce({
        data: [interaction],
        nextCursor: {
          lastCreatedAt: '2026-01-01T00:00:00.000Z',
          lastId: 10,
        },
      })
      .mockResolvedValueOnce({ data: [], nextCursor: null });

    await service.handleBatchTrainingUpload();

    expect(lockService.runWithLock).toHaveBeenCalledWith(
      'interaction:training:lock',
      60,
      expect.any(Function),
    );
    expect(repo.findLatestByCreatedAtAndId).toHaveBeenNthCalledWith(
      1,
      '2025-12-31T00:00:00.000Z',
      9,
      10000,
    );

    const uploadArgs = storage.uploadBuffer.mock.calls[0] as [
      Buffer,
      string,
      string,
    ];
    expect(uploadArgs[1]).toBe('interactions/interactions_10_10.jsonl');
    expect(uploadArgs[2]).toBe('application/jsonl');
    expect(uploadArgs[0].toString('utf-8')).toContain('"userId":"u1"');
    expect(uploadArgs[0].toString('utf-8')).toContain('"movieId":2');

    expect(redis.hset).toHaveBeenCalledWith(
      'interaction:training:checkpoint',
      {
        lastCreatedAt: '2026-01-01T00:00:00.000Z',
        lastId: '10',
      },
      24 * 60 * 60,
    );
    expect(producer.publishTrainingRequest).toHaveBeenCalledWith(
      { folder: 'interactions' },
      expect.any(String),
    );
  });

  it('không có checkpoint/interaction mới → không upload, vẫn publish request', async () => {
    repo.findLatestByCreatedAtAndId.mockResolvedValue({
      data: [],
      nextCursor: null,
    });

    await service.handleBatchTrainingUpload();

    expect(repo.findLatestByCreatedAtAndId).toHaveBeenCalledWith(
      null,
      null,
      10000,
    );
    expect(storage.uploadBuffer).not.toHaveBeenCalled();
    expect(redis.hset).not.toHaveBeenCalled();
    expect(producer.publishTrainingRequest).toHaveBeenCalledTimes(1);
  });

  it('lỗi khi query DB → log và rethrow để nhả lock', async () => {
    const dbError = new Error('db down');
    repo.findLatestByCreatedAtAndId.mockRejectedValue(dbError);

    await expect(service.handleBatchTrainingUpload()).rejects.toBe(dbError);

    expect(loggerError).toHaveBeenCalledWith(
      'Failed to run interaction batch cron job',
      dbError,
    );
    expect(producer.publishTrainingRequest).not.toHaveBeenCalled();
  });

  it('onModuleInit đăng ký cron theo env CRON_TIME_TRAINING_UPLOAD', () => {
    config.get.mockReturnValue('0 0 */6 * * *');

    service.onModuleInit();

    expect(config.get).toHaveBeenCalledWith('CRON_TIME_TRAINING_UPLOAD');
    expect(schedulerRegistry.addCronJob).toHaveBeenCalledWith(
      'interaction-training-upload',
      expect.objectContaining({ cronTime: '0 0 */6 * * *' }),
    );
  });

  it('onModuleInit dùng lịch mặc định khi không có env', () => {
    config.get.mockReturnValue(undefined);

    service.onModuleInit();

    expect(schedulerRegistry.addCronJob).toHaveBeenCalledWith(
      'interaction-training-upload',
      expect.objectContaining({ cronTime: '0 0 */6 * * *' }),
    );
  });
});
