import React from 'react';
import { BarChart3, Cpu, Vote } from 'lucide-react';
import {
  BENCHMARK_SUMMARY,
  MODEL_SPECS,
  PIPELINE_STAGES,
} from '../data/benchmarkData';

export const BenchmarksPage: React.FC = () => {
  const summary = BENCHMARK_SUMMARY;

  const kpis = [
    {
      label: 'Greedy Pass@1 EX',
      value: `${summary.greedy.executionAccuracyPct.toFixed(1)}%`,
      detail: `+${summary.matched100Slice.deltaPts.toFixed(1)} pp vs Zero-Shot on N=${summary.matched100Slice.nExamples} · P50 ${(summary.greedy.p50LatencyMs / 1000).toFixed(1)}s`,
      accent: false,
      color: 'var(--qa-text-primary)',
    },
    {
      label: 'Majority@8 Consensus EX',
      value: `${summary.majority8.executionAccuracyPct.toFixed(1)}%`,
      detail: `+${summary.majority8.deltaVsGreedyPts.toFixed(1)} pp vs Greedy · P50 ${(summary.majority8.p50LatencyMs / 1000).toFixed(1)}s`,
      accent: true,
      color: 'var(--qa-accent)',
    },
    {
      label: 'Consensus Precision',
      value: `${summary.majority8.decisionStatus.CONSENSUS_ELECTED.accuracy.toFixed(1)}%`,
      detail: `${summary.majority8.decisionStatus.CONSENSUS_ELECTED.correctCount}/${summary.majority8.decisionStatus.CONSENSUS_ELECTED.count} correct (${summary.majority8.decisionStatus.CONSENSUS_ELECTED.pct.toFixed(1)}% coverage)`,
      accent: false,
      color: 'var(--qa-success)',
    },
    {
      label: 'Valid SQL (Majority@8)',
      value: `${summary.majority8.sqlValidityPct.toFixed(1)}%`,
      detail: `Greedy ${summary.greedy.sqlValidityPct.toFixed(1)}% → Maj@8 ${summary.majority8.sqlValidityPct.toFixed(1)}%`,
      accent: false,
      color: 'var(--qa-text-primary)',
    },
  ];

  return (
    <div className="qa-page-container" style={{ maxWidth: '1280px' }}>
      {/* Concise Header */}
      <div className="qa-section-card" style={{ padding: '1.15rem 1.25rem' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          <BarChart3 size={20} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
          <div style={{ minWidth: 0 }}>
            <h1 style={{ fontSize: '18px', fontWeight: 800 }}>Spider 1.0 Benchmarks &amp; Model</h1>
            <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              {summary.nExamples.toLocaleString()} held-out examples across {summary.evalDatabasesNote}.
            </p>
          </div>
        </div>
      </div>

      {/* 4 Core KPI Tiles */}
      <div className="qa-grid-cards-md">
        {kpis.map(kpi => (
          <div
            key={kpi.label}
            className="qa-section-card"
            style={{
              padding: '1.1rem',
              borderColor: kpi.accent ? 'var(--qa-accent)' : 'var(--qa-border)',
            }}
          >
            <div style={{ fontSize: '12px', fontWeight: 600, color: kpi.accent ? 'var(--qa-accent)' : 'var(--qa-text-muted)' }}>
              {kpi.label}
            </div>
            <div style={{ fontSize: '26px', fontWeight: 800, marginTop: '6px', color: kpi.color }}>
              {kpi.value}
            </div>
            <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)', marginTop: '4px' }}>
              {kpi.detail}
            </div>
          </div>
        ))}
      </div>

      {/* Stage Progression Table */}
      <div className="qa-section-card">
        <h2 style={{ fontSize: '15px', fontWeight: 700, marginBottom: '12px' }}>
          Alignment Stage Progression
        </h2>

        <div className="qa-table-wrap">
          <table className="qa-table" style={{ minWidth: '580px' }}>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Configuration</th>
                <th style={{ textAlign: 'right' }}>Exec Accuracy</th>
                <th style={{ textAlign: 'right' }}>Valid SQL</th>
                <th>Summary</th>
              </tr>
            </thead>
            <tbody>
              {PIPELINE_STAGES.map(stage => (
                <tr key={stage.stageId}>
                  <td>
                    <span
                      style={{
                        fontSize: '11px',
                        fontWeight: 700,
                        backgroundColor: 'var(--qa-bg-elevated)',
                        padding: '2px 8px',
                        borderRadius: '4px',
                        border: '1px solid var(--qa-border)',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {stage.tag}
                    </span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>{stage.name}</div>
                    <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>
                      {stage.model} · {stage.sampleScope}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 800, fontFamily: 'var(--qa-font-mono)' }}>
                    <span
                      style={{
                        color:
                          stage.executionAccuracy >= 63
                            ? 'var(--qa-success)'
                            : stage.executionAccuracy >= 57
                            ? 'var(--qa-accent)'
                            : 'var(--qa-text-primary)',
                      }}
                    >
                      {stage.executionAccuracy.toFixed(1)}%
                    </span>
                  </td>
                  <td style={{ textAlign: 'right', fontFamily: 'var(--qa-font-mono)', fontSize: '12px' }}>
                    {stage.sqlValidity.toFixed(1)}%
                  </td>
                  <td style={{ fontSize: '12px', color: 'var(--qa-text-secondary)' }}>
                    {stage.keyMilestone}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Model Specs + Majority@8 Decision Telemetry */}
      <div className="qa-grid-cards-lg">
        <div className="qa-section-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Cpu size={17} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Model &amp; Alignment Spec</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', fontSize: '12px' }}>
            {MODEL_SPECS.map(spec => (
              <div key={spec.label} className="qa-kv-row">
                <span style={{ color: 'var(--qa-text-muted)' }}>{spec.label}</span>
                <span className="qa-kv-value">{spec.value}</span>
              </div>
            ))}
          </div>
        </div>

        <div className="qa-section-card" style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
            <Vote size={17} color="var(--qa-accent)" style={{ flexShrink: 0 }} />
            <h2 style={{ fontSize: '15px', fontWeight: 700 }}>Majority@8 Outcome Breakdown</h2>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {Object.entries(summary.majority8.decisionStatus).map(([key, item]) => {
              const isElected = key === 'CONSENSUS_ELECTED';
              const isLowConf = key === 'LOW_CONFIDENCE';

              return (
                <div
                  key={key}
                  style={{
                    padding: '9px 12px',
                    borderRadius: 'var(--qa-radius-sm)',
                    backgroundColor: 'var(--qa-bg-elevated)',
                    border: '1px solid var(--qa-border)',
                  }}
                >
                  <div className="qa-flex-between-wrap" style={{ gap: '6px', marginBottom: '2px' }}>
                    <span
                      style={{
                        fontSize: '12px',
                        fontWeight: 700,
                        color: isElected
                          ? 'var(--qa-success)'
                          : isLowConf
                          ? 'var(--qa-warning)'
                          : 'var(--qa-text-primary)',
                      }}
                    >
                      {key.replace(/_/g, ' ')}
                    </span>
                    <span style={{ fontSize: '12px', fontFamily: 'var(--qa-font-mono)', fontWeight: 700 }}>
                      {item.count} ({item.pct}%) · {item.accuracy.toFixed(1)}% Acc
                    </span>
                  </div>
                  <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)' }}>
                    {item.meaning}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
};
