export interface SnapshotRuleIdentity {
  identitySchemaVersion: 1;
  parserVersion: string;
  parserBuildSha256: string;
  parserConfigVersion: string;
  configSha256: string;
  factSchemaVersion: string;
  factSchemaSha256: string;
  domainAdapterVersion: string;
  adapterSha256: string;
  manualDecisionVersion: string;
  decisionSetSha256: string;
  defaultsSha256: string;
}
export interface SnapshotIdentity extends SnapshotRuleIdentity { sourceSha256: string }
