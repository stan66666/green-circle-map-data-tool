import { createVersion4Database, insertVersion4TowerCatalog } from '@/test/database-fixture.js';
import { runMigrations } from '../migrations/migrate.js';

describe('Migration 8: map data role', () => {
  it('keeps existing maps as user data and constrains packaged roles', () => {
    const database = createVersion4Database();
    insertVersion4TowerCatalog(database);

    runMigrations(database);

    const columns = database.prepare('PRAGMA table_info(maps)').all() as Array<{ name: string }>;
    expect(columns.map((column) => column.name)).toContain('data_role');
    expect(database.prepare('SELECT data_role FROM maps WHERE id = ?').get('map-1'))
      .toEqual({ data_role: 'user' });
    expect(() => database.prepare('UPDATE maps SET data_role = ? WHERE id = ?')
      .run('baseline', 'map-1')).not.toThrow();
    expect(() => database.prepare('UPDATE maps SET data_role = ? WHERE id = ?')
      .run('invalid', 'map-1')).toThrow();
    const indexes = (
      database.prepare("SELECT name FROM sqlite_master WHERE type = 'index'").all()
    ) as unknown as Array<{ name: string }>;
    expect(indexes.map((index) => index.name)).toContain('idx_maps_data_role_modified_at');
    expect(database.prepare('SELECT MAX(version) AS version FROM schema_migrations').get())
      .toEqual({ version: 8 });
    expect(database.prepare('PRAGMA foreign_key_check').all()).toEqual([]);
    database.close();
  });
});
