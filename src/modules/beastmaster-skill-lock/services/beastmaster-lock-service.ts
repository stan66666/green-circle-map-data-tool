import { spawn, execFile, type ChildProcessWithoutNullStreams } from 'node:child_process';
import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { promisify } from 'node:util';
import { createInterface } from 'node:readline';
import verified from '../../../../config/beastmaster-verified-profiles.json' with { type: 'json' };
const defaultMap = verified.maps.find((m) => m.name === 'CURRENT_PLATFORM_TEST')!;
type MapProfile = typeof verified.maps[number];
type RuntimeProfile = typeof verified.runtime[number];
import type { BeastmasterLockConfiguration, BeastmasterLockState } from '../types/beastmaster-skill-lock.js';
import { sha256 } from './jass-patch.js';

const runFile = promisify(execFile);
const emptyMetrics = { primaryHits: 0, secondaryHits: 0, applyChecks: 0, applyFailures: 0, lastOriginal: 0, lastFinal: 0, seventhPreserved: 0 };
export const beastmasterGameDirectory = verified.runtime.find((r) => r.name === 'CURRENT_LOCAL_TEST')!.gameDirectory;
const messages: Record<string, string> = {
  WAITING_FOR_GAME: '已准备，请先核对所有玩家的配置哈希，再启动魔兽。',
  CONTROLLER_STARTING: '正在启动游戏监测，请等待准备完成。',
  GAME_RUNNING_OFF: '魔兽正在运行，配置已锁定；本功能关闭。',
  GAME_ALREADY_RUNNING: '工具启动时魔兽已运行；本次不接入，配置锁定至魔兽退出。',
  GAME_DETECTION_FAILED: '无法读取魔兽进程：请使用与魔兽相同的管理员权限启动本程序；当前拒绝接入并锁定配置。',
  WAITING_FOR_MODULE: '等待魔兽加载已支持的游戏模块，配置已锁定。',
  GAME_FOUND: '已识别魔兽进程，正在核对实际模块。',
  REQUIRED_MODULES_READY: '实际游戏模块已就绪，正在严格验证必要接口。',
  LIVE_INTERFACE_PASS: '必要接口和 Game.dll 内部编译边界验证通过。',
  NEW_JASS_INTERCEPT_POINT_HIT: '已命中 Game.dll 编译前入口，正在验证实际地图脚本。',
  REQUIRED_SYMBOLS_VERIFIED: '本功能实际使用的运行时接口验证通过。',
  MAP_PROFILE_READY: '地图与脚本 Profile 已预先验证，等待运行时内容匹配。',
  BRIDGE_READY: '桥接已加载，正在确认拦截安装。',
  PLATFORM_RUNTIME_CONFLICT: '本功能必需接口存在运行时冲突；未绕过平台修改。',
  MODULE_VERIFICATION_FAILED: '必要模块验证未通过，拒绝接入。',
  UNKNOWN_MAP: '实际脚本未匹配已验证 Profile；保留原脚本并关闭替换。',
  BRIDGE_STARTING: '正在验证运行模块并接入。',
  ARMED: '已接入当前已验证运行时，等待加载兼容地图；尚无捕获实机结果。',
  UNSUPPORTED_RUNTIME: '当前运行时的必要结构或组件完整性验证未通过。',
  UNSUPPORTED_MAP: '当前地图的兽王捕获结构尚未通过验证。',
  SCRIPT_INTERCEPTED: '地图与脚本已匹配，兽王运行时分支已接入；请查看实机命中计数。',
  VERSION_MISMATCH: '游戏、地图或运行时组件版本不匹配，拒绝启用。',
  FAULT: '运行时验证失败，已关闭技能替换并执行恢复；请查看日志。',
  RESTORED: '技能替换已关闭，运行时拦截位置已恢复。',
  RESTORE_CONFLICT: '发现其它程序改变了拦截位置；已关闭替换，保留其它程序状态，请查看日志。',
  RESTORE_PENDING: '技能替换已关闭，仍在等待运行时恢复确认。',
  SESSION_ALREADY_OWNED: '此魔兽进程已有本功能的控制实例，拒绝重复接入。',
  SESSION_REQUIRES_GAME_RESTART: '此魔兽进程保留了已关闭的运行时实例；请在下一次启动魔兽前配置。',
  BRIDGE_FAILED: '运行时接入失败，未确认生效；请查看日志。',
  UNAVAILABLE: '运行时组件或指定地图不可用，无法启用。',
};

export class BeastmasterLockError extends Error {
  constructor(readonly code: string, message: string) { super(message); }
}
export function validateBeastmasterConfiguration(value: unknown): BeastmasterLockConfiguration {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new BeastmasterLockError('VALIDATION_FAILED', '配置无效');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => key !== 'enabled' && key !== 'selectedSkillId') ||
      typeof input.enabled !== 'boolean' || typeof input.selectedSkillId !== 'string' || !verified.maps.some((map) => input.selectedSkillId === map.alchemySkillId)) {
    throw new BeastmasterLockError('VALIDATION_FAILED', '仅支持当前已解析的点金术内部 ID');
  }
  return { enabled: input.enabled, selectedSkillId: input.selectedSkillId };
}
export interface BeastmasterHashIdentity {
  warcraftVersion: string; warcraftExeSha256: string; stormDllSha256: string; compatibilitySchema: number;
  beastmasterIds: string[]; captureAbilityId: string; alchemySkillId: string; alchemyResultIndex: number; patchSha256: string;
}
export function beastmasterConfigurationHash(programVersion: string, configuration: BeastmasterLockConfiguration,
  mapHash: string, gameHash: string, runtimeIdentity = 'UNKNOWN', resolved?: BeastmasterHashIdentity): string {
  return sha256(JSON.stringify({ schemaVersion: 2, programVersion, mapSha256: mapHash, gameDllSha256: gameHash,
    ...resolved, runtimeIdentity, beastmasterSkillLock: configuration.enabled, selectedSkillId: configuration.selectedSkillId }));
}
export function assertConfigurationEditable(runtimeLocked: boolean, freshGamePid: number): void {
  if (runtimeLocked || freshGamePid > 0) throw new BeastmasterLockError('GAME_CONFIGURATION_LOCKED', '魔兽正在运行，配置已锁定；请在启动魔兽前配置');
}

interface Options {
  runtimeRoot: string; nativeDirectory: string; programVersion: string; mapPath: string | null;
  log: (entry: Readonly<Record<string, unknown>>) => void;
  gameDirectory?: string; gameDllPath?: string;
}

export class BeastmasterLockService {
  private configuration: BeastmasterLockConfiguration = { enabled: false, selectedSkillId: defaultMap.alchemySkillId };
  private child: ChildProcessWithoutNullStreams | null = null;
  private supported = false;
  private locked = false;
  private runtimeState = 'UNAVAILABLE';
  private mapHash = 'UNKNOWN';
  private gameHash = 'UNKNOWN';
  private runtimeIdentity = 'UNKNOWN';
  private metrics = { ...emptyMetrics };
  private changing = false;
  private disposed = false;
  private recoveryTimer: ReturnType<typeof setTimeout> | null = null;
  private gameDirectory: string;
  private gameDllPath: string;
  private selectedMap: MapProfile | null = null;
  private selectedRuntime: RuntimeProfile | null = null;
  private compatibilityReasons: string[] = [];
  private readonly executable: string;
  constructor(private readonly options: Options) {
    const preferred = verified.maps.find((m) => path.resolve(m.mapPath) === path.resolve(options.mapPath ?? '')) ?? defaultMap;
    const runtime = verified.runtime.find((r) => r.name === preferred.runtimeProfile)!;
    this.gameDirectory = options.gameDirectory ?? runtime.gameDirectory;
    this.gameDllPath = options.gameDllPath ?? (options.gameDirectory ? path.join(options.gameDirectory, 'Game.dll') : runtime.gameDllPath);
    this.executable = path.join(options.nativeDirectory, 'beastmaster-controller.exe');
  }
  private async hashFile(file: string | null): Promise<string> {
    return file ? readFile(file).then(sha256).catch(() => 'UNKNOWN') : 'UNKNOWN';
  }
  private async verifyAssets(): Promise<void> {
    const [mapHash, gameHash, warcraftHash, stormHash, build, profilesHash, executable, bridge] = await Promise.all([
      this.hashFile(this.options.mapPath), this.hashFile(this.gameDllPath),
      this.hashFile(path.join(this.gameDirectory,'War3.exe')), this.hashFile(path.join(this.gameDirectory,'Storm.dll')),
      readFile(path.join(this.options.nativeDirectory,'build.json'),'utf8').then((text) => JSON.parse(text) as Record<string,unknown>).catch(() => null),
      this.hashFile(path.join(this.options.nativeDirectory,'profiles.json')),
      this.hashFile(this.executable), this.hashFile(path.join(this.options.nativeDirectory,'beastmaster-bridge.dll')),
    ]);
    this.mapHash=mapHash; this.gameHash=gameHash;
    this.selectedMap=verified.maps.find((m) => m.mapSha256 === mapHash) ?? null;
    this.selectedRuntime=verified.runtime.find((r) => r.gameDllSha256 === gameHash && r.warcraftExeSha256 === warcraftHash && r.stormDllSha256 === stormHash) ?? null;
    this.compatibilityReasons=[];
    if (!this.selectedMap) this.compatibilityReasons.push(mapHash==='UNKNOWN'?'无法读取当前测试地图。':'当前地图尚未完成兽王捕获结构验证，请适配实际地图。');
    if (!this.selectedRuntime) this.compatibilityReasons.push(`实际游戏文件与已验证结构 Profile 不一致：War3=${warcraftHash}，Game=${gameHash}，Storm=${stormHash}。`);
    const payloadHashes=await Promise.all(verified.maps.map((m) => this.hashFile(path.join(this.options.nativeDirectory,m.payloadFile))));
    const payloads=build?.payloads as Record<string,unknown> | undefined;
    const integrity=build?.profileHash===sha256(JSON.stringify(verified)) && build.profilesSha256===profilesHash &&
      build.controllerSha256===executable && build.bridgeSha256===bridge &&
      verified.maps.every((m,i) => payloadHashes[i]===m.replacementFunctionHash && payloads?.[m.payloadFile]===payloadHashes[i]);
    if (!integrity) this.compatibilityReasons.push('原生组件、Profile 或生成补丁完整性检查失败。');
    this.runtimeIdentity=integrity ? sha256(JSON.stringify([profilesHash,executable,bridge,...payloadHashes])) : 'UNKNOWN';
    this.supported=!!this.selectedMap && !!this.selectedRuntime && integrity;
    if (!this.supported) this.runtimeState=this.selectedMap?'UNSUPPORTED_RUNTIME':'UNSUPPORTED_MAP';
    this.options.log({event:'profile-validation',runtimeProfile:this.selectedRuntime?.name,mapProfile:this.selectedMap?.name,
      warcraftVersion:this.selectedRuntime?.warcraftVersion,mapHash,gameHash,warcraftHash,stormHash,integrity,reasons:this.compatibilityReasons});
  }
  private async probeGame(): Promise<number> {
    try {
      const { stdout } = await runFile(this.executable, ['--probe', this.gameDirectory], { windowsHide: true, timeout: 5000 });
      const value = JSON.parse(stdout) as { state?: unknown; pid?: unknown };
      if (value.state !== 'PROBE' || typeof value.pid !== 'number' || !Number.isInteger(value.pid) || value.pid < 0) throw new Error('PROBE_FAILED');
      return value.pid;
    } catch { throw new BeastmasterLockError('GAME_DETECTION_FAILED', '无法确认魔兽运行状态，拒绝修改配置'); }
  }
  async initialize(): Promise<void> {
    try {
      this.configuration = validateBeastmasterConfiguration(JSON.parse(await readFile(this.configPath(), 'utf8')));
    } catch { /* First run or invalid persisted input uses OFF. */ }
    await this.verifyAssets();
    if (!this.supported) { this.configuration.enabled = false; return; }
    await this.startController();
  }
  private configPath(): string { return path.join(this.options.runtimeRoot, 'config/beastmaster-skill-lock.json'); }
  private async persist(): Promise<void> {
    const file = this.configPath(); await mkdir(path.dirname(file), { recursive: true });
    const temporary = `${file}.${process.pid}.tmp`;
    await writeFile(temporary, JSON.stringify(this.configuration, null, 2) + '\n', 'utf8');
    await rename(temporary, file);
  }
  getState(): BeastmasterLockState {
    const map=this.selectedMap,runtime=this.selectedRuntime;
    const resolved=map && runtime ? {warcraftVersion:runtime.warcraftVersion,warcraftExeSha256:runtime.warcraftExeSha256,
      stormDllSha256:runtime.stormDllSha256,compatibilitySchema:verified.schemaVersion,beastmasterIds:map.beastmasterIds,
      captureAbilityId:map.captureAbilityId,alchemySkillId:map.alchemySkillId,alchemyResultIndex:map.resultIndex,patchSha256:map.replacementFunctionHash} : undefined;
    return {...this.configuration,programVersion:this.options.programVersion,mapVersion:map?.mapVersion ?? 'UNKNOWN',
      mapSha256:this.mapHash,warcraftVersion:runtime?.warcraftVersion ?? 'UNKNOWN',gameDllSha256:this.gameHash,
      warcraftExeSha256:runtime?.warcraftExeSha256 ?? 'UNKNOWN',stormDllSha256:runtime?.stormDllSha256 ?? 'UNKNOWN',
      resolvedSkillIndex:map?.resultIndex,patchSha256:map?.replacementFunctionHash,profileName:map?.name ?? 'UNKNOWN',
      compatibility:{runtime:runtime?'PASS':'FAIL',map:map?'PASS':'FAIL',loader:runtime?'PASS':'FAIL',flow:map?'PASS':'FAIL',
        patch:this.supported?'PASS':'FAIL',reasons:[...this.compatibilityReasons]},
      configHash:beastmasterConfigurationHash(this.options.programVersion,this.configuration,this.mapHash,this.gameHash,this.runtimeIdentity,resolved),
      supported:this.supported,configurationLocked:this.locked,runtimeState:this.runtimeState,
      runtimeMessage:this.compatibilityReasons.length ? this.compatibilityReasons.join(' ') : messages[this.runtimeState] ?? '运行时未确认；请查看日志。',
      liveVerification:'READY_FOR_LIVE_TEST',metrics:{...this.metrics}};
  }
  async updateConfiguration(value: unknown): Promise<BeastmasterLockState> {
    const next = validateBeastmasterConfiguration(value);
    if (this.disposed || this.changing) throw new BeastmasterLockError('BUSY', '配置正在保存，请稍后重试');
    const previous = { ...this.configuration };
    this.changing = true;
    try {
      assertConfigurationEditable(this.locked, await this.probeGame());
      await this.verifyAssets();
      if (next.enabled && !this.supported) throw new BeastmasterLockError('UNSUPPORTED_RUNTIME', this.getState().runtimeMessage);
      await this.stopController();
      // Check again after asynchronous shutdown; a game may have started during it.
      assertConfigurationEditable(this.locked, await this.probeGame());
      this.configuration = next; await this.persist();
      await this.startController();
      this.options.log({ event: 'configuration-saved', ...this.configuration, configHash: this.getState().configHash });
      return this.getState();
    } catch (error) {
      this.configuration = previous;
      // A game can start between the two probes. Keep watching with the original config.
      if (!this.child && !this.disposed) await this.startController();
      throw error;
    } finally { this.changing = false; }
  }
  private async startController(): Promise<void> {
    if (this.child || !this.supported || !this.options.mapPath || this.disposed) return;
    this.runtimeState = 'CONTROLLER_STARTING'; this.metrics = { ...emptyMetrics };
    const child = spawn(this.executable, [this.gameDirectory, this.options.mapPath,
      this.configuration.enabled ? '1' : '0', String(process.pid), this.getState().configHash, this.gameDllPath],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    let settleReady: () => void = () => {};
    const ready = new Promise<void>((resolve) => { settleReady = resolve; });
    const readyTimeout = setTimeout(() => { if (this.runtimeState === 'CONTROLLER_STARTING') this.runtimeState = 'UNAVAILABLE'; settleReady(); }, 5000);
    const acknowledge = () => { clearTimeout(readyTimeout); settleReady(); };
    child.stdin.on('error', (error) => this.options.log({ event: 'controller-input-error', message: error.message }));
    let previous = '';
    createInterface({ input: child.stdout }).on('line', (line) => {
      try {
        const event = JSON.parse(line) as Record<string, unknown>;
        if (typeof event.state !== 'string' || !(event.state in messages)) throw new Error('INVALID_RUNTIME_EVENT');
        if (this.child !== child) return;
        this.runtimeState = event.state;
        if (typeof event.runtimeIndex==='number' && verified.runtime[event.runtimeIndex]) {
          this.selectedRuntime=verified.runtime[event.runtimeIndex]; this.gameHash=this.selectedRuntime.gameDllSha256;
        }
        if (typeof event.mapIndex==='number' && verified.maps[event.mapIndex]) {
          this.selectedMap=verified.maps[event.mapIndex]; this.mapHash=this.selectedMap.mapSha256;
        }
        if (typeof event.frozen === 'boolean') this.locked = event.frozen;
        for (const key of Object.keys(emptyMetrics) as (keyof typeof emptyMetrics)[]) {
          const value = event[key]; if (typeof value === 'number' && Number.isInteger(value) && value >= 0) this.metrics[key] = value;
        }
        const meaningful = JSON.stringify(event);
        if (previous !== meaningful) { this.options.log({ event: 'runtime-status', ...event, configHash: this.getState().configHash }); previous = meaningful; }
        acknowledge();
      } catch (error) { this.options.log({ event: 'invalid-runtime-output', message: String(error) }); }
    });
    child.stderr.on('data', (data: Buffer) => this.options.log({ event: 'runtime-stderr', message: data.toString('utf8').slice(0, 1000) }));
    child.on('error', (error) => { if (this.child === child) this.runtimeState = 'UNAVAILABLE'; this.options.log({ event: 'controller-error', message: error.message }); acknowledge(); });
    child.on('exit', (code) => {
      if (this.child === child) { this.child = null; if (!['RESTORED', 'FAULT', 'RESTORE_CONFLICT', 'VERSION_MISMATCH', 'PLATFORM_RUNTIME_CONFLICT', 'MODULE_VERIFICATION_FAILED', 'UNKNOWN_MAP'].includes(this.runtimeState)) this.runtimeState = 'UNAVAILABLE'; }
      this.options.log({ event: 'controller-exit', code });
      acknowledge();
      if (!this.disposed && !this.changing) this.watchAfterExit();
    });
    await ready;
  }
  private watchAfterExit(): void {
    if (this.recoveryTimer || this.disposed) return;
    this.recoveryTimer = setTimeout(() => {
      this.recoveryTimer = null;
      void (async () => {
        if (this.disposed || this.child) return;
        if (this.changing) { this.watchAfterExit(); return; }
        this.changing = true;
        try {
          if (await this.probeGame()) { this.locked = true; this.watchAfterExit(); return; }
          this.locked = false; await this.verifyAssets(); await this.startController();
        } catch (error) { this.options.log({ event: 'recovery-probe-failed', message: String(error) }); this.watchAfterExit(); }
        finally { this.changing = false; }
      })();
    }, 1000);
  }
  private async stopController(): Promise<void> {
    const child = this.child; if (!child) return;
    if (child.exitCode !== null || child.signalCode !== null) { this.child = null; return; }
    await new Promise<void>((resolve) => {
      const timer = setTimeout(() => {
        this.options.log({ event: 'controller-stop-timeout', restoration: 'heartbeat-fallback', controllerPid: child.pid });
        child.kill(); resolve();
      }, 6500);
      child.once('exit', () => { clearTimeout(timer); resolve(); });
      if (!child.stdin.destroyed) child.stdin.write('STOP\n');
    });
    if (this.child === child) this.child = null;
  }
  async dispose(): Promise<void> {
    this.disposed = true; if (this.recoveryTimer) clearTimeout(this.recoveryTimer);
    this.recoveryTimer = null; await this.stopController();
  }
}
