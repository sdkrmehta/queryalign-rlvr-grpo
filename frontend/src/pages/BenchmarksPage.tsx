import React, { useState } from 'react';
import { Check, Copy, Cpu, ShieldCheck, Vote } from 'lucide-react';
import {
  BENCHMARK_SUMMARY,
  MODEL_SPECS,
  PIPELINE_STAGES,
} from '../data/benchmarkData';

const OUTCOME_COLORS: Record<string, string> = {
  CONSENSUS_ELECTED: 'var(--qa-success)',
  LOW_CONFIDENCE: 'var(--qa-warning)',
  NO_CONSENSUS_TIE: 'var(--qa-accent-strong)',
  ALL_FAILED: 'var(--qa-error)',
};

export const BenchmarksPage: React.FC = () => {
  const summary = BENCHMARK_SUMMARY;
  const [copiedSha, setCopiedSha] = useState(false);

  const kpis = [
    {
      label: 'Greedy Pass@1 EX',
      value: `${summary.greedy.executionAccuracyPct.toFixed(1)}%`,
      detail: `+${summary.matched100Slice.deltaPts.toFixed(1)} pp vs Zero-Shot (N=${summary.matched100Slice.nExamples}) · P50 ${(summary.greedy.p50LatencyMs / 1000).toFixed(1)}s`,
      accent: false,
      color: 'var(--qa-text-primary)',
    },
    {
      label: 'Majority@8 Consensus EX',
      value: `${summary.majority8.executionAccuracyPct.toFixed(1)}%`,
      detail: `+${summary.majority8.deltaVsGreedyPts.toFixed(1)} pp vs Greedy · P50 ${(summary.majority8.p50LatencyMs / 1000).toFixed(1)}s`,
      accent: true,
      color: 'var(--qa-accent-ink)',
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

  const handleCopySha = () => {
    navigator.clipboard.writeText(summary.adapterSha256);
    setCopiedSha(true);
    setTimeout(() => setCopiedSha(false), 1800);
  };

  return (
    <div className="qa-page-container" style={{ maxWidth: '1280px' }}>
      {/* Page Hero */}
      <div className="qa-page-hero">
        <div style={{ minWidth: 0 }}>
          <h1 className="qa-page-title">Spider 1.0 Evaluation &amp; Benchmarks</h1>
          <p className="qa-page-subtitle qa-tabular">
            {summary.nExamples.toLocaleString()} held-out dev queries across{' '}
            {summary.evalDatabasesNote}.
          </p>
        </div>

        <span
          className="qa-badge qa-badge-primary"
          style={{ fontFamily: 'var(--qa-font-mono)' }}
        >
          Qwen2.5-Coder-1.5B · GRPO + Majority@8
        </span>
      </div>

      {/* 4 Core KPI Tiles */}
      <div className="qa-grid-cards-md">
        {kpis.map(kpi => (
          <div
            key={kpi.label}
            className="qa-section-card"
            style={{
              padding: '18px 20px',
              borderColor: kpi.accent ? 'var(--qa-accent-border)' : undefined,
              boxShadow: kpi.accent
                ? '0 0 0 1px var(--qa-accent-subtle), var(--qa-shadow-sm)'
                : undefined,
            }}
          >
            <div
              style={{
                fontSize: '11.5px',
                fontWeight: 600,
                textTransform: 'uppercase',
                letterSpacing: '0.04em',
                color: kpi.accent ? 'var(--qa-accent-ink)' : 'var(--qa-text-muted)',
              }}
            >
              {kpi.label}
            </div>
            <div
              className="qa-tabular"
              style={{
                fontSize: '30px',
                fontWeight: 700,
                letterSpacing: '-0.03em',
                marginTop: '8px',
                color: kpi.color,
              }}
            >
              {kpi.value}
            </div>
            <div
              className="qa-tabular"
              style={{ fontSize: '11.5px', color: 'var(--qa-text-muted)', marginTop: '6px' }}
            >
              {kpi.detail}
            </div>
          </div>
        ))}
      </div>

      {/* Visual Stage Progression Chart + Table */}
      <section className="qa-surface" style={{ overflow: 'hidden' }}>
        <div
          className="qa-flex-between-wrap"
          style={{
            padding: '14px 20px',
            backgroundColor: 'var(--qa-bg-elevated)',
            borderBottom: '1px solid var(--qa-border)',
          }}
        >
          <div>
            <h2 style={{ fontSize: '15px', fontWeight: 600 }}>Alignment Stage Progression</h2>
            <p style={{ fontSize: '12px', color: 'var(--qa-text-muted)', marginTop: '2px' }}>
              Execution Accuracy (EX %) and SQL Validity across training &amp; test-time consensus stages
            </p>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px', fontSize: '11.5px', color: 'var(--qa-text-secondary)' }}>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '3px', backgroundColor: 'var(--qa-accent-strong)' }} />
              Execution Accuracy
            </span>
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <span style={{ width: '10px', height: '10px', borderRadius: '3px', backgroundColor: 'var(--qa-success)' }} />
              SQL Validity
            </span>
          </div>
        </div>

        {/* Visual Horizontal Bar Comparison */}
        <div
          style={{
            padding: '18px 20px',
            display: 'flex',
            flexDirection: 'column',
            gap: '14px',
            borderBottom: '1px solid var(--qa-border-subtle)',
          }}
        >
          {PIPELINE_STAGES.map(stage => (
            <div
              key={stage.stageId}
              className="qa-benchmark-stage-row"
            >
              <div style={{ minWidth: 0 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                  <span
                    className="qa-badge qa-badge-neutral"
                    style={{ fontSize: '10px', padding: '2px 7px' }}
                  >
                    {stage.tag}
                  </span>
                  <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--qa-text-primary)' }}>
                    {stage.name}
                  </span>
                </div>
                <div style={{ fontSize: '11px', color: 'var(--qa-text-muted)', marginTop: '3px' }}>
                  {stage.sampleScope}
                </div>
              </div>

              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px', minWidth: 0 }}>
                {/* Execution Accuracy Bar */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      flex: 1,
                      height: '8px',
                      borderRadius: '999px',
                      backgroundColor: 'var(--qa-bg-elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${stage.executionAccuracy}%`,
                        height: '100%',
                        borderRadius: '999px',
                        background:
                          stage.stageId === 4
                            ? 'linear-gradient(90deg, #A2D2FF, #34D399)'
                            : 'linear-gradient(90deg, #A2D2FF, #67B4FA)',
                        transition: 'width 0.4s var(--qa-ease-out)',
                      }}
                    />
                  </div>
                  <span
                    className="qa-tabular"
                    style={{
                      width: '54px',
                      textAlign: 'right',
                      fontSize: '12px',
                      fontWeight: 700,
                      fontFamily: 'var(--qa-font-mono)',
                      color: 'var(--qa-text-primary)',
                    }}
                  >
                    {stage.executionAccuracy.toFixed(1)}%
                  </span>
                </div>

                {/* Valid SQL Bar */}
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                  <div
                    style={{
                      flex: 1,
                      height: '5px',
                      borderRadius: '999px',
                      backgroundColor: 'var(--qa-bg-elevated)',
                      overflow: 'hidden',
                    }}
                  >
                    <div
                      style={{
                        width: `${stage.sqlValidity}%`,
                        height: '100%',
                        borderRadius: '999px',
                        backgroundColor: 'var(--qa-success)',
                        opacity: 0.85,
                      }}
                    />
                  </div>
                  <span
                    className="qa-tabular"
                    style={{
                      width: '54px',
                      textAlign: 'right',
                      fontSize: '11px',
                      fontFamily: 'var(--qa-font-mono)',
                      color: 'var(--qa-text-muted)',
                    }}
                  >
                    {stage.sqlValidity.toFixed(1)}%
                  </span>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Detailed Stage Table */}
        <div className="qa-table-wrap">
          <table className="qa-table" style={{ minWidth: '600px' }}>
            <thead>
              <tr>
                <th>Stage</th>
                <th>Configuration</th>
                <th style={{ textAlign: 'right' }}>Exec Accuracy</th>
                <th style={{ textAlign: 'right' }}>Valid SQL</th>
                <th>Milestone</th>
              </tr>
            </thead>
            <tbody>
              {PIPELINE_STAGES.map(stage => (
                <tr key={stage.stageId}>
                  <td>
                    <span className="qa-badge qa-badge-neutral">{stage.tag}</span>
                  </td>
                  <td>
                    <div style={{ fontWeight: 600, fontSize: '13px' }}>{stage.name}</div>
                    <div style={{ fontSize: '11.5px', color: 'var(--qa-text-muted)' }}>
                      {stage.model} · {stage.sampleScope}
                    </div>
                  </td>
                  <td
                    className="qa-tabular"
                    style={{ textAlign: 'right', fontWeight: 700, fontFamily: 'var(--qa-font-mono)' }}
                  >
                    <span
                      style={{
                        color:
                          stage.executionAccuracy >= 63
                            ? 'var(--qa-success)'
                            : stage.executionAccuracy >= 57
                            ? 'var(--qa-accent-ink)'
                            : 'var(--qa-text-primary)',
                      }}
                    >
                      {stage.executionAccuracy.toFixed(1)}%
                    </span>
                  </td>
                  <td
                    className="qa-tabular"
                    style={{ textAlign: 'right', fontFamily: 'var(--qa-font-mono)', fontSize: '12.5px' }}
                  >
                    {stage.sqlValidity.toFixed(1)}%
                  </td>
                  <td style={{ fontSize: '12.5px', color: 'var(--qa-text-secondary)' }}>
                    {stage.keyMilestone}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Bottom 2-Column Technical Telemetry */}
      <div className="qa-grid-cards-lg">
        {/* Majority@8 Outcome Distribution */}
        <section className="qa-surface" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
          <div className="qa-flex-between-wrap">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Vote size={16} color="var(--qa-accent-ink)" />
              <h2 style={{ fontSize: '15px', fontWeight: 600 }}>Majority@8 Outcome Calibration</h2>
            </div>
            <span className="qa-badge qa-badge-neutral qa-tabular">N = 1,034</span>
          </div>

          {/* Proportional Stacked Distribution Bar */}
          <div
            style={{
              display: 'flex',
              height: '10px',
              borderRadius: '999px',
              overflow: 'hidden',
              gap: '2px',
              backgroundColor: 'var(--qa-bg-elevated)',
            }}
            aria-label="Majority@8 decision outcome proportions"
          >
            {Object.entries(summary.majority8.decisionStatus).map(([key, item]) => (
              <div
                key={key}
                style={{
                  width: `${item.pct}%`,
                  backgroundColor: OUTCOME_COLORS[key] || 'var(--qa-text-muted)',
                }}
                title={`${key.replace(/_/g, ' ')}: ${item.pct}% (${item.count})`}
              />
            ))}
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
            {Object.entries(summary.majority8.decisionStatus).map(([key, item]) => {
              const barColor = OUTCOME_COLORS[key] || 'var(--qa-text-primary)';
              return (
                <div
                  key={key}
                  style={{
                    padding: '11px 13px',
                    borderRadius: 'var(--qa-radius-md)',
                    backgroundColor: 'var(--qa-bg-elevated)',
                    border: '1px solid var(--qa-border-subtle)',
                  }}
                >
                  <div className="qa-flex-between-wrap" style={{ gap: '8px', marginBottom: '4px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '7px',
                        fontSize: '12px',
                        fontWeight: 600,
                        color: 'var(--qa-text-primary)',
                      }}
                    >
                      <span
                        style={{
                          width: '8px',
                          height: '8px',
                          borderRadius: '50%',
                          backgroundColor: barColor,
                        }}
                      />
                      <span>{key.replace(/_/g, ' ')}</span>
                    </span>

                    <span
                      className="qa-tabular"
                      style={{
                        fontSize: '12px',
                        fontFamily: 'var(--qa-font-mono)',
                        fontWeight: 600,
                        color: barColor,
                      }}
                    >
                      {item.count} ({item.pct}%) · {item.accuracy.toFixed(1)}% Acc
                    </span>
                  </div>
                  <div style={{ fontSize: '11.5px', color: 'var(--qa-text-muted)' }}>
                    {item.meaning}
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Model & Alignment Spec */}
        <section className="qa-surface" style={{ padding: '20px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <div className="qa-flex-between-wrap">
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Cpu size={16} color="var(--qa-accent-ink)" />
              <h2 style={{ fontSize: '15px', fontWeight: 600 }}>Model &amp; Guardrail Specs</h2>
            </div>
            <span className="qa-badge qa-badge-success">
              <ShieldCheck size={11.5} />
              <span>Verified</span>
            </span>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column' }}>
            {MODEL_SPECS.map(spec => {
              const isSha = spec.label === 'Adapter SHA-256';
              return (
                <div key={spec.label} className="qa-kv-row">
                  <span style={{ fontSize: '12.5px', color: 'var(--qa-text-muted)' }}>
                    {spec.label}
                  </span>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span className="qa-kv-value">{spec.value}</span>
                    {isSha && (
                      <button
                        type="button"
                        onClick={handleCopySha}
                        className="qa-btn-ghost"
                        style={{ padding: '3px 7px', fontSize: '11px' }}
                        title="Copy full Adapter SHA-256"
                      >
                        {copiedSha ? (
                          <Check size={12} color="var(--qa-success)" />
                        ) : (
                          <Copy size={12} />
                        )}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    </div>
  );
};
