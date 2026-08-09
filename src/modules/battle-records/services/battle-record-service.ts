import type { GrowthTowerRepository } from '../../growth-towers/repository/growth-tower-repository.js';
import type { GrowthTower } from '../../growth-towers/types/growth-tower.js';
import type { HeroTowerRepository } from '../../hero-towers/repository/hero-tower-repository.js';
import type { HeroTower } from '../../hero-towers/types/hero-tower.js';
import type { MapRepository } from '../../maps/repository/map-repository.js';
import type { MapRecord } from '../../maps/types/map.js';
import type { BattleRecordGrowthTowerRepository } from '../repository/battle-record-growth-tower-repository.js';
import type { BattleRecordHeroTowerRepository } from '../repository/battle-record-hero-tower-repository.js';
import type { BattleRecordRepository } from '../repository/battle-record-repository.js';
import { BattleRecordRepositoryError } from '../types/battle-record-error.js';
import type {
  BattleRecord,
  BattleRecordCreateInput,
  BattleRecordDeletionScope,
  BattleRecordDetail,
  BattleRecordFilters,
  BattleRecordGrowthTower,
  BattleRecordGrowthTowerCreateRow,
  BattleRecordGrowthTowerInput,
  BattleRecordHeroTower,
  BattleRecordHeroTowerCreateRow,
  BattleRecordHeroTowerInput,
  BattleRecordSnapshot,
  BattleRecordSnapshotType,
  BattleRecordUpdateInput,
  PaginatedResult,
  BattleRecordListItem,
  BattleRecordMapOption,
  BattleRecordGrowthTowerOption,
  BattleRecordHeroTowerOption,
} from '../types/battle-record.js';
import {
  BattleRecordServiceError,
  type BattleRecordServiceErrorCode,
} from '../types/battle-record-service-error.js';
import { parseBattleRecordSnapshot } from './battle-record-snapshot.js';
import { createBattleRecordSnapshot } from './battle-record-snapshot.js';
import { BattleRecordValidator } from './battle-record-validation.js';

export interface BattleRecordServiceLogEntry {
  operation: string;
  code: BattleRecordServiceErrorCode;
  recordId?: string;
  retryable: boolean;
}

export interface BattleRecordServiceDependencies {
  battleRecords: BattleRecordRepository;
  growthUsages: BattleRecordGrowthTowerRepository;
  heroUsages: BattleRecordHeroTowerRepository;
  maps: MapRepository;
  growthTowers: GrowthTowerRepository;
  heroTowers: HeroTowerRepository;
  createId: () => string;
  now: () => string;
  log: (entry: BattleRecordServiceLogEntry) => void;
}

export class BattleRecordService {
  private readonly validator = new BattleRecordValidator();

  constructor(private readonly dependencies: BattleRecordServiceDependencies) {}

  createBattleRecord(input: BattleRecordCreateInput): BattleRecordDetail {
    try {
      const validated = this.validator.validateCreateInput(input);
      const map = this.requireWritableMap(validated.mapId);
      const growthTowers = this.resolveGrowthTowers(
        validated.growthTowers,
        validated.mapId,
      );
      const heroTowers = this.resolveHeroTowers(
        validated.heroTowers,
        validated.mapId,
      );
      const recordId = this.dependencies.createId();
      const timestamp = this.dependencies.now();
      const growthRows = this.buildGrowthRows(
        recordId,
        validated.growthTowers,
        growthTowers,
        timestamp,
      );
      const heroRows = this.buildHeroRows(
        recordId,
        validated.heroTowers,
        heroTowers,
        timestamp,
      );

      try {
        this.dependencies.battleRecords.withTransaction((context) => {
          this.dependencies.battleRecords.create(
            {
              id: recordId,
              mapId: map.id,
              mapNameSnapshot: map.name,
              mapVersionSnapshot: map.version,
              mapFileHashSnapshot: map.fileHash,
              playedAt: validated.playedAt,
              playerCount: validated.playerCount,
              difficulty: validated.difficulty,
              durationSeconds: validated.durationSeconds,
              result: validated.result,
              towerDataStatus: validated.towerDataStatus,
              notes: validated.notes,
              createdAt: timestamp,
              updatedAt: timestamp,
              deletedAt: null,
            },
            context,
          );
          this.dependencies.growthUsages.createMany(growthRows, context);
          this.dependencies.heroUsages.createMany(heroRows, context);
        });
      } catch (error) {
        throw this.error(
          'TRANSACTION_FAILED',
          '保存对局失败，所有写入已回滚。',
          { recordId },
          error,
          true,
        );
      }
      return this.getBattleRecordDetail(recordId);
    } catch (error) {
      throw this.report('createBattleRecord', error);
    }
  }

  getBattleRecordDetail(
    recordId: string,
    scope: BattleRecordDeletionScope = 'withDeleted',
  ): BattleRecordDetail {
    try {
      const record = this.dependencies.battleRecords.getById(recordId, scope);
      if (!record) {
        throw this.error(
          'BATTLE_RECORD_NOT_FOUND',
          '未找到对局记录。',
          { recordId },
        );
      }
      const growthTowers =
        this.dependencies.growthUsages.listByBattleRecordId(recordId);
      const heroTowers =
        this.dependencies.heroUsages.listByBattleRecordId(recordId);
      return this.composeDetail(record, growthTowers, heroTowers);
    } catch (error) {
      throw this.report('getBattleRecordDetail', error, recordId);
    }
  }

  listBattleRecords(
    filters: BattleRecordFilters = {},
  ): PaginatedResult<BattleRecordListItem> {
    try {
      return this.dependencies.battleRecords.list(
        this.validator.validateFilters(filters),
      );
    } catch (error) {
      throw this.report('listBattleRecords', error);
    }
  }

  listActiveMapOptions(): BattleRecordMapOption[] {
    try {
      return this.dependencies.maps.listMaps('active').map((map) => ({
        id: map.id,
        name: map.name,
        version: map.version,
      }));
    } catch (error) {
      throw this.report('listActiveMapOptions', error);
    }
  }

  listActiveGrowthTowerOptions(
    mapId: string,
  ): BattleRecordGrowthTowerOption[] {
    try {
      this.requireWritableMap(mapId);
      return this.dependencies.growthTowers
        .list({ mapId, deletionScope: 'active', sortBy: 'name', sortDirection: 'asc' })
        .map((tower) => ({
          id: tower.id,
          mapId: tower.mapId,
          name: tower.towerName,
          internalId: tower.internalId,
          identityKey: tower.identityKey,
          type: tower.towerType,
        }));
    } catch (error) {
      throw this.report('listActiveGrowthTowerOptions', error);
    }
  }

  listActiveHeroTowerOptions(mapId: string): BattleRecordHeroTowerOption[] {
    try {
      this.requireWritableMap(mapId);
      return this.dependencies.heroTowers
        .list({ mapId, deletionScope: 'active', sortBy: 'name', sortDirection: 'asc' })
        .map((tower) => ({
          id: tower.id,
          mapId: tower.mapId,
          name: tower.heroName,
          internalId: tower.internalId,
          identityKey: tower.identityKey,
          type: tower.heroType,
        }));
    } catch (error) {
      throw this.report('listActiveHeroTowerOptions', error);
    }
  }

  updateBattleRecord(input: BattleRecordUpdateInput): BattleRecordDetail {
    try {
      const before = this.requireEditableAggregate(input.id);
      if (before.record.updatedAt !== input.expectedUpdatedAt) {
        throw this.error(
          'CONCURRENT_UPDATE_CONFLICT',
          '对局已被其他操作修改，请刷新后重试。',
          { recordId: input.id },
          undefined,
          true,
        );
      }

      const targetMapId = input.mapId ?? before.record.mapId;
      const mapChanged = targetMapId !== before.record.mapId;
      if (
        mapChanged &&
        input.confirmMapChange !== true &&
        input.changeMapConfirmed !== true
      ) {
        throw this.error(
          'MAP_CHANGE_CONFIRMATION_REQUIRED',
          '更换地图版本前必须明确确认。',
          { recordId: input.id, mapId: targetMapId },
        );
      }
      const targetMap = this.requireWritableMap(targetMapId);
      const targetStatus = input.towerDataStatus ?? before.record.towerDataStatus;
      const growthInputs = this.resolveUpdateGrowthInputs(
        input,
        before.growthTowers,
        mapChanged,
        targetStatus,
      );
      const heroInputs = this.resolveUpdateHeroInputs(
        input,
        before.heroTowers,
        mapChanged,
        targetStatus,
      );
      const validated = this.validator.validateCreateInput({
        mapId: targetMapId,
        playedAt: input.playedAt ?? before.record.playedAt,
        difficulty: input.difficulty ?? before.record.difficulty,
        result: input.result ?? before.record.result,
        playerCount: Object.hasOwn(input, 'playerCount')
          ? input.playerCount ?? null
          : before.record.playerCount,
        durationSeconds: Object.hasOwn(input, 'durationSeconds')
          ? input.durationSeconds ?? null
          : before.record.durationSeconds,
        notes: input.notes ?? before.record.notes,
        towerDataStatus: targetStatus,
        growthTowers: growthInputs,
        heroTowers: heroInputs,
      });
      const replaceGrowth =
        mapChanged ||
        input.growthTowers !== undefined ||
        targetStatus === 'not_recorded';
      const replaceHero =
        mapChanged ||
        input.heroTowers !== undefined ||
        targetStatus === 'not_recorded';
      // 未替换的历史明细保留原快照，不按当前塔状态重新解释。
      const growthCatalog = replaceGrowth
        ? this.resolveGrowthTowers(validated.growthTowers, targetMapId)
        : new Map<string, GrowthTower>();
      const heroCatalog = replaceHero
        ? this.resolveHeroTowers(validated.heroTowers, targetMapId)
        : new Map<string, HeroTower>();
      const timestamp = this.dependencies.now();
      const snapshotType: BattleRecordSnapshotType = mapChanged
        ? 'battle_record_map_change'
        : 'battle_record_update';
      const snapshot = createBattleRecordSnapshot({
        snapshotType,
        capturedAt: timestamp,
        record: before.record,
        growthTowers: before.growthTowers,
        heroTowers: before.heroTowers,
      });
      const snapshotId = this.dependencies.createId();
      const growthRows = replaceGrowth
        ? this.buildGrowthRows(
            input.id,
            validated.growthTowers,
            growthCatalog,
            timestamp,
          )
        : [];
      const heroRows = replaceHero
        ? this.buildHeroRows(
            input.id,
            validated.heroTowers,
            heroCatalog,
            timestamp,
          )
        : [];

      try {
        this.dependencies.battleRecords.withTransaction((context) => {
          try {
            this.dependencies.battleRecords.insertSnapshot(
              snapshotId,
              before.record.mapId,
              input.id,
              snapshotType,
              snapshot,
              timestamp,
              context,
            );
          } catch (error) {
            throw this.error(
              'SNAPSHOT_CREATION_FAILED',
              '保存修改前快照失败，本次修改已取消。',
              { recordId: input.id },
              error,
              true,
            );
          }
          this.dependencies.battleRecords.update(
            {
              id: input.id,
              expectedUpdatedAt: input.expectedUpdatedAt,
              updatedAt: timestamp,
              mapId: targetMap.id,
              mapNameSnapshot: mapChanged
                ? targetMap.name
                : before.record.mapNameSnapshot,
              mapVersionSnapshot: mapChanged
                ? targetMap.version
                : before.record.mapVersionSnapshot,
              mapFileHashSnapshot: mapChanged
                ? targetMap.fileHash
                : before.record.mapFileHashSnapshot,
              playedAt: validated.playedAt,
              playerCount: validated.playerCount,
              difficulty: validated.difficulty,
              durationSeconds: validated.durationSeconds,
              result: validated.result,
              towerDataStatus: validated.towerDataStatus,
              notes: validated.notes,
            },
            context,
          );
          if (replaceGrowth) {
            this.dependencies.growthUsages.replaceForRecord(
              input.id,
              growthRows,
              context,
            );
          }
          if (replaceHero) {
            this.dependencies.heroUsages.replaceForRecord(
              input.id,
              heroRows,
              context,
            );
          }
        });
      } catch (error) {
        if (error instanceof BattleRecordServiceError) throw error;
        throw this.error(
          'TRANSACTION_FAILED',
          '修改对局失败，所有写入已回滚。',
          { recordId: input.id },
          error,
          true,
        );
      }
      return this.getBattleRecordDetail(input.id);
    } catch (error) {
      throw this.report('updateBattleRecord', error, input.id);
    }
  }

  softDeleteBattleRecord(
    recordId: string,
    expectedUpdatedAt: string,
    confirmed: boolean,
  ): BattleRecordDetail {
    try {
      if (!confirmed) {
        throw this.error(
          'VALIDATION_FAILED',
          '删除对局前必须再次确认。',
          { recordId },
        );
      }
      const before = this.requireEditableAggregate(recordId);
      if (before.record.updatedAt !== expectedUpdatedAt) {
        throw this.error(
          'CONCURRENT_UPDATE_CONFLICT',
          '对局已被其他操作修改，请刷新后重试。',
          { recordId },
          undefined,
          true,
        );
      }
      const timestamp = this.dependencies.now();
      const snapshot = createBattleRecordSnapshot({
        snapshotType: 'battle_record_delete',
        capturedAt: timestamp,
        record: before.record,
        growthTowers: before.growthTowers,
        heroTowers: before.heroTowers,
      });
      const snapshotId = this.dependencies.createId();

      try {
        this.dependencies.battleRecords.withTransaction((context) => {
          try {
            this.dependencies.battleRecords.insertSnapshot(
              snapshotId,
              before.record.mapId,
              recordId,
              'battle_record_delete',
              snapshot,
              timestamp,
              context,
            );
          } catch (error) {
            throw this.error(
              'SNAPSHOT_CREATION_FAILED',
              '保存删除前快照失败，本次删除已取消。',
              { recordId },
              error,
              true,
            );
          }
          this.dependencies.battleRecords.softDelete(
            recordId,
            expectedUpdatedAt,
            timestamp,
            context,
          );
        });
      } catch (error) {
        if (error instanceof BattleRecordServiceError) throw error;
        throw this.error(
          'TRANSACTION_FAILED',
          '删除对局失败，所有写入已回滚。',
          { recordId },
          error,
          true,
        );
      }
      return this.getBattleRecordDetail(recordId, 'withDeleted');
    } catch (error) {
      throw this.report('softDeleteBattleRecord', error, recordId);
    }
  }

  listBattleRecordSnapshots(recordId: string): BattleRecordSnapshot[] {
    try {
      return this.dependencies.battleRecords
        .listSnapshots(recordId)
        .map(parseBattleRecordSnapshot);
    } catch (error) {
      throw this.report('listBattleRecordSnapshots', error, recordId);
    }
  }

  getBattleRecordSnapshot(snapshotId: string): BattleRecordSnapshot | null {
    try {
      const snapshot = this.dependencies.battleRecords.getSnapshot(snapshotId);
      return snapshot === null ? null : parseBattleRecordSnapshot(snapshot);
    } catch (error) {
      throw this.report('getBattleRecordSnapshot', error);
    }
  }

  hasMapReference(
    mapId: string,
    scope: BattleRecordDeletionScope = 'withDeleted',
  ): boolean {
    try {
      return this.dependencies.battleRecords.list({
        mapId,
        deletionScope: scope,
        page: 1,
        pageSize: 1,
      }).total > 0;
    } catch (error) {
      throw this.report('hasMapReference', error);
    }
  }

  hasGrowthTowerReference(
    growthTowerId: string,
    scope: BattleRecordDeletionScope = 'withDeleted',
  ): boolean {
    try {
      return this.dependencies.growthUsages.hasTowerReference(
        growthTowerId,
        scope,
      );
    } catch (error) {
      throw this.report('hasGrowthTowerReference', error);
    }
  }

  hasHeroTowerReference(
    heroTowerId: string,
    scope: BattleRecordDeletionScope = 'withDeleted',
  ): boolean {
    try {
      return this.dependencies.heroUsages.hasTowerReference(heroTowerId, scope);
    } catch (error) {
      throw this.report('hasHeroTowerReference', error);
    }
  }

  private requireWritableMap(mapId: string): MapRecord {
    const map = this.dependencies.maps.getByIds([mapId], 'withArchived').get(mapId);
    if (!map) {
      throw this.error('MAP_NOT_FOUND', '未找到所选地图版本。', { mapId });
    }
    if (map.deletedAt !== null) {
      throw this.error('MAP_ARCHIVED', '已归档地图不能新增或改写对局。', {
        mapId,
      });
    }
    return map;
  }

  private requireEditableAggregate(recordId: string): {
    record: BattleRecord;
    growthTowers: BattleRecordGrowthTower[];
    heroTowers: BattleRecordHeroTower[];
  } {
    const record = this.dependencies.battleRecords.getIncludingDeletedById(recordId);
    if (!record) {
      throw this.error(
        'BATTLE_RECORD_NOT_FOUND',
        '未找到对局记录。',
        { recordId },
      );
    }
    if (record.deletedAt !== null) {
      throw this.error(
        'BATTLE_RECORD_ALREADY_DELETED',
        '该对局已经删除，不能重复操作。',
        { recordId },
      );
    }
    return {
      record,
      growthTowers:
        this.dependencies.growthUsages.listByBattleRecordId(recordId),
      heroTowers: this.dependencies.heroUsages.listByBattleRecordId(recordId),
    };
  }

  private resolveUpdateGrowthInputs(
    input: BattleRecordUpdateInput,
    existing: BattleRecordGrowthTower[],
    mapChanged: boolean,
    status: BattleRecordCreateInput['towerDataStatus'],
  ): BattleRecordGrowthTowerInput[] {
    if (status === 'not_recorded') return input.growthTowers ?? [];
    if (input.growthTowers !== undefined) return input.growthTowers;
    if (mapChanged) return [];
    return existing.map((usage) => ({
      growthTowerId: usage.growthTowerId,
      finalLevel: usage.finalLevel,
      totalDamage: usage.totalDamage,
      kills: usage.kills,
      investment: usage.investment,
      extraData: usage.extraData,
    }));
  }

  private resolveUpdateHeroInputs(
    input: BattleRecordUpdateInput,
    existing: BattleRecordHeroTower[],
    mapChanged: boolean,
    status: BattleRecordCreateInput['towerDataStatus'],
  ): BattleRecordHeroTowerInput[] {
    if (status === 'not_recorded') return input.heroTowers ?? [];
    if (input.heroTowers !== undefined) return input.heroTowers;
    if (mapChanged) return [];
    return existing.map((usage) => ({
      heroTowerId: usage.heroTowerId,
      finalLevel: usage.finalLevel,
      totalDamage: usage.totalDamage,
      kills: usage.kills,
      investment: usage.investment,
      extraData: usage.extraData,
    }));
  }

  private resolveGrowthTowers(
    inputs: BattleRecordGrowthTowerInput[],
    mapId: string,
  ): Map<string, GrowthTower> {
    const ids = inputs.map((input) => input.growthTowerId);
    const towers = this.dependencies.growthTowers.getByIds(ids, 'withDeleted');
    for (const id of ids) {
      const tower = towers.get(id);
      if (!tower) {
        throw this.error('GROWTH_TOWER_NOT_FOUND', '未找到所选成长塔。', {
          growthTowerId: id,
        });
      }
      if (tower.deletedAt !== null) {
        throw this.error('GROWTH_TOWER_DELETED', '已删除成长塔不能加入新对局。', {
          growthTowerId: id,
        });
      }
      if (tower.mapId !== mapId) {
        throw this.error(
          'GROWTH_TOWER_MAP_MISMATCH',
          '成长塔不属于本局地图版本。',
          { growthTowerId: id, mapId },
        );
      }
    }
    return towers;
  }

  private resolveHeroTowers(
    inputs: BattleRecordHeroTowerInput[],
    mapId: string,
  ): Map<string, HeroTower> {
    const ids = inputs.map((input) => input.heroTowerId);
    const towers = this.dependencies.heroTowers.getByIds(ids, 'withDeleted');
    for (const id of ids) {
      const tower = towers.get(id);
      if (!tower) {
        throw this.error('HERO_TOWER_NOT_FOUND', '未找到所选英雄塔。', {
          heroTowerId: id,
        });
      }
      if (tower.deletedAt !== null) {
        throw this.error('HERO_TOWER_DELETED', '已删除英雄塔不能加入新对局。', {
          heroTowerId: id,
        });
      }
      if (tower.mapId !== mapId) {
        throw this.error(
          'HERO_TOWER_MAP_MISMATCH',
          '英雄塔不属于本局地图版本。',
          { heroTowerId: id, mapId },
        );
      }
    }
    return towers;
  }

  private buildGrowthRows(
    recordId: string,
    inputs: BattleRecordGrowthTowerInput[],
    towers: Map<string, GrowthTower>,
    timestamp: string,
  ): BattleRecordGrowthTowerCreateRow[] {
    return inputs.map((input) => {
      const tower = towers.get(input.growthTowerId);
      if (!tower) throw new Error('resolved growth tower missing');
      return {
        id: this.dependencies.createId(),
        battleRecordId: recordId,
        growthTowerId: tower.id,
        towerNameSnapshot: tower.towerName,
        towerInternalIdSnapshot: tower.internalId,
        towerLegacyIdSnapshot: tower.legacyId,
        towerIdentityKeySnapshot: tower.identityKey,
        towerTypeSnapshot: tower.towerType,
        towerUpdatedAtSnapshot: tower.updatedAt,
        finalLevel: input.finalLevel,
        totalDamage: input.totalDamage,
        kills: input.kills,
        investment: input.investment,
        extraData: input.extraData,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    });
  }

  private buildHeroRows(
    recordId: string,
    inputs: BattleRecordHeroTowerInput[],
    towers: Map<string, HeroTower>,
    timestamp: string,
  ): BattleRecordHeroTowerCreateRow[] {
    return inputs.map((input) => {
      const tower = towers.get(input.heroTowerId);
      if (!tower) throw new Error('resolved hero tower missing');
      return {
        id: this.dependencies.createId(),
        battleRecordId: recordId,
        heroTowerId: tower.id,
        towerNameSnapshot: tower.heroName,
        towerInternalIdSnapshot: tower.internalId,
        towerLegacyIdSnapshot: tower.legacyId,
        towerIdentityKeySnapshot: tower.identityKey,
        towerTypeSnapshot: tower.heroType,
        towerUpdatedAtSnapshot: tower.updatedAt,
        finalLevel: input.finalLevel,
        totalDamage: input.totalDamage,
        kills: input.kills,
        investment: input.investment,
        extraData: input.extraData,
        createdAt: timestamp,
        updatedAt: timestamp,
      };
    });
  }

  private composeDetail(
    record: BattleRecord,
    growthTowers: BattleRecordGrowthTower[],
    heroTowers: BattleRecordHeroTower[],
  ): BattleRecordDetail {
    const map = this.dependencies.maps
      .getByIds([record.mapId], 'withArchived')
      .get(record.mapId) ?? null;
    const currentGrowthTowers = this.dependencies.growthTowers.getByIds(
      growthTowers.map((tower) => tower.growthTowerId),
      'withDeleted',
    );
    const currentHeroTowers = this.dependencies.heroTowers.getByIds(
      heroTowers.map((tower) => tower.heroTowerId),
      'withDeleted',
    );
    return {
      record,
      growthTowers,
      heroTowers,
      currentMap: map,
      currentMapStatus:
        map === null ? 'missing' : map.deletedAt === null ? 'active' : 'archived',
      currentGrowthTowers: Object.fromEntries(
        growthTowers.map((usage) => [
          usage.growthTowerId,
          currentGrowthTowers.get(usage.growthTowerId) ?? null,
        ]),
      ),
      currentGrowthTowerStatuses: Object.fromEntries(
        growthTowers.map((usage) => {
          const tower = currentGrowthTowers.get(usage.growthTowerId);
          return [
            usage.growthTowerId,
            tower === undefined
              ? 'missing'
              : tower.deletedAt === null
                ? 'active'
                : 'deleted',
          ];
        }),
      ),
      currentHeroTowers: Object.fromEntries(
        heroTowers.map((usage) => [
          usage.heroTowerId,
          currentHeroTowers.get(usage.heroTowerId) ?? null,
        ]),
      ),
      currentHeroTowerStatuses: Object.fromEntries(
        heroTowers.map((usage) => {
          const tower = currentHeroTowers.get(usage.heroTowerId);
          return [
            usage.heroTowerId,
            tower === undefined
              ? 'missing'
              : tower.deletedAt === null
                ? 'active'
                : 'deleted',
          ];
        }),
      ),
    };
  }

  private error(
    code: BattleRecordServiceErrorCode,
    userMessage: string,
    context: Record<string, string | number | boolean | null | undefined> = {},
    cause?: unknown,
    retryable = false,
  ): BattleRecordServiceError {
    return new BattleRecordServiceError({
      code,
      userMessage,
      context,
      cause,
      retryable,
    });
  }

  private report(
    operation: string,
    error: unknown,
    recordId?: string,
  ): BattleRecordServiceError {
    let serviceError: BattleRecordServiceError;
    if (error instanceof BattleRecordServiceError) {
      serviceError = error;
    } else if (
      error instanceof BattleRecordRepositoryError &&
      error.code === 'CONCURRENT_UPDATE_CONFLICT'
    ) {
      serviceError = this.error(
        'CONCURRENT_UPDATE_CONFLICT',
        '对局已被其他操作修改，请刷新后重试。',
        { recordId },
        error,
        true,
      );
    } else {
      serviceError = this.error(
        'TRANSACTION_FAILED',
        '对局操作失败，请重试。',
        { recordId },
        error,
        true,
      );
    }
    this.dependencies.log({
      operation,
      code: serviceError.code,
      recordId,
      retryable: serviceError.retryable,
    });
    return serviceError;
  }
}
