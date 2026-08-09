import { Activity, Cpu, Database, Radar } from 'lucide-react';

interface TechnologyHomeCommandDeckProps {
  growthTowerCount: number;
  heroTowerCount: number;
  latestVersion: string | null;
  mapCount: number;
}

const signalBars = Array.from({ length: 22 }, (_, index) => index);

export function TechnologyHomeCommandDeck({
  growthTowerCount,
  heroTowerCount,
  latestVersion,
  mapCount,
}: TechnologyHomeCommandDeckProps) {
  return (
    <section className="technology-home-command-deck" aria-label="科技主题数据中枢">
      <div className="technology-home-reactor" aria-hidden="true">
        <span className="technology-home-reactor-ring reactor-ring-outer" />
        <span className="technology-home-reactor-ring reactor-ring-middle" />
        <span className="technology-home-reactor-ring reactor-ring-inner" />
        <span className="technology-home-reactor-sweep" />
        <span className="technology-home-reactor-core"><Cpu size={28} /></span>
        <i className="reactor-node reactor-node-cyan" />
        <i className="reactor-node reactor-node-magenta" />
        <i className="reactor-node reactor-node-amber" />
      </div>

      <div className="technology-home-command-copy">
        <small><Activity size={13} /> NIGHT CITY COMMAND // LOCAL</small>
        <h2>全息数据中枢</h2>
        <p>当前地图仓库、塔资料与版本索引已经接入本地战术链路。</p>
        <div className="technology-home-signal" aria-hidden="true">
          {signalBars.map((bar) => <i key={bar} />)}
        </div>
      </div>

      <dl className="technology-home-telemetry">
        <div>
          <dt><Radar size={14} />活动版本</dt>
          <dd>{latestVersion ?? '尚未登记'}</dd>
          <small>VERSION LINK</small>
        </div>
        <div>
          <dt><Database size={14} />地图节点</dt>
          <dd>{mapCount}</dd>
          <small>ARCHIVE NODES</small>
        </div>
        <div>
          <dt><Cpu size={14} />塔数据</dt>
          <dd>{growthTowerCount + heroTowerCount}</dd>
          <small>TOWER RECORDS</small>
        </div>
      </dl>
    </section>
  );
}
